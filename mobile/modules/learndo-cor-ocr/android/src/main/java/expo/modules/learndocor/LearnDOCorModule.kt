package expo.modules.learndocor

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.PdfRenderer
import android.media.ExifInterface
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.os.Build
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max

// The bundled Latin model processes documents locally. No image, URI or OCR text is logged.
class LearnDOCorModule : Module() {
  private val executor = Executors.newSingleThreadExecutor()
  private val busy = AtomicBoolean(false)
  private val cancelled = AtomicBoolean(false)
  private val maxBytes = 20L * 1024 * 1024
  private fun discardPickerCopy(uri: String) {
    val context = appContext.reactContext ?: return
    val source = Uri.parse(uri)
    if (source.scheme != "file") return
    val file = File(source.path ?: "").canonicalFile
    val root = File(context.cacheDir, "DocumentPicker").canonicalFile
    if (file.path.startsWith(root.path + File.separator)) file.delete()
  }
  override fun definition() = ModuleDefinition {
    Name("LearnDOCor")
    AsyncFunction("cancel") { cancelled.set(true) }
    AsyncFunction("discard") { uri: String -> try { discardPickerCopy(uri) } catch (_: Exception) { } }
    AsyncFunction("recognize") { uri: String, promise: Promise ->
      if (!busy.compareAndSet(false, true)) {
        promise.reject("COR_BUSY", "Finish or cancel the current scan first.", null)
      } else {
        cancelled.set(false)
        executor.execute {
          var temporary: File? = null
          var recognizer: TextRecognizer? = null
          try {
            val engine = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS).also { recognizer = it }
            val context = appContext.reactContext ?: throw IllegalStateException()
            val source = Uri.parse(uri)
            require(source.scheme == "file" || source.scheme == "content")
            val directory = File(context.cacheDir, "learndo-cor").apply { mkdirs() }
            directory.listFiles()?.forEach { it.delete() }
            val local = File(directory, UUID.randomUUID().toString()).also { temporary = it }
            context.contentResolver.openInputStream(source).use { input ->
              require(input != null)
              local.outputStream().use { output ->
                val buffer = ByteArray(8192); var total = 0L
                while (true) {
                  check(!cancelled.get())
                  val count = input.read(buffer); if (count < 0) break
                  total += count; require(total <= maxBytes); output.write(buffer, 0, count)
                }
              }
            }
            discardPickerCopy(uri)
            val words = mutableListOf<Map<String, Any>>()
            val pdfWords = mutableListOf<Map<String, Any>>()
            fun recognize(bitmap: Bitmap, page: Int) {
              try {
                check(!cancelled.get())
                val result = Tasks.await(engine.process(InputImage.fromBitmap(bitmap, 0)), 25, TimeUnit.SECONDS)
                check(!cancelled.get())
                for (block in result.textBlocks) for (line in block.lines) for (element in line.elements) {
                  val box = element.boundingBox ?: continue
                  require(words.size < 8000 && element.text.length <= 500)
                  words.add(mapOf("text" to element.text, "page" to page, "x" to box.left,
                    "y" to box.top, "width" to box.width(), "height" to box.height()))
                }
              } finally { bitmap.recycle() }
            }
            val signature = local.inputStream().use { input -> ByteArray(5).also { input.read(it) } }
            var pages = 1
            if (String(signature, Charsets.US_ASCII) == "%PDF-") {
              ParcelFileDescriptor.open(local, ParcelFileDescriptor.MODE_READ_ONLY).use { descriptor ->
                PdfRenderer(descriptor).use { renderer ->
                  require(renderer.pageCount in 1..5); pages = renderer.pageCount
                  for (index in 0 until renderer.pageCount) renderer.openPage(index).use { page ->
                    check(!cancelled.get())
                    if (Build.VERSION.SDK_INT >= 35) {
                      // Read real positioned PDF text; do not estimate character positions.
                      // OCR is retained independently for image-only or unsupported pages.
                      try {
                        for (content in page.textContents) {
                          val lines = content.text.lines().filter { it.isNotBlank() }
                          val bounds = content.bounds
                          val parts = if (bounds.size == 1) listOf(content.text.replace(Regex("\\s+"), " ").trim() to bounds[0])
                            else if (lines.size == bounds.size) lines.zip(bounds) else continue
                          for ((part, box) in parts) {
                            val value = part.trim()
                            if (value.length > 500 || box.width() <= 0 || box.height() <= 0) continue
                            require(pdfWords.size < 8000)
                            pdfWords.add(mapOf("text" to value, "page" to index, "x" to box.left,
                              "y" to box.top, "width" to box.width(), "height" to box.height()))
                          }
                        }
                      } catch (_: Exception) { pdfWords.removeAll { it["page"] == index } }
                    }
                    val scale = 2600.0 / max(page.width, page.height)
                    val bitmap = Bitmap.createBitmap(max(1, (page.width * scale).toInt()), max(1, (page.height * scale).toInt()), Bitmap.Config.ARGB_8888)
                    Canvas(bitmap).drawColor(Color.WHITE)
                    try { page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY) }
                    catch (error: Exception) { bitmap.recycle(); throw error }
                    recognize(bitmap, index)
                  }
                }
              }
            } else {
              val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
              BitmapFactory.decodeFile(local.path, bounds)
              require(bounds.outWidth > 0 && bounds.outHeight > 0)
              var sample = 1
              while (max(bounds.outWidth, bounds.outHeight) / sample > 3200) sample *= 2
              val bitmap = BitmapFactory.decodeFile(local.path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: throw IllegalArgumentException()
              val orientation = try { ExifInterface(local.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) } catch (_: Exception) { 1 }
              val matrix = Matrix()
              when (orientation) {
                2 -> matrix.setScale(-1f, 1f)
                3 -> matrix.setRotate(180f)
                4 -> matrix.setScale(1f, -1f)
                5 -> { matrix.setRotate(90f); matrix.postScale(-1f, 1f) }
                6 -> matrix.setRotate(90f)
                7 -> { matrix.setRotate(270f); matrix.postScale(-1f, 1f) }
                8 -> matrix.setRotate(270f)
              }
              val upright = if (matrix.isIdentity) bitmap else Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true).also { if (it !== bitmap) bitmap.recycle() }
              recognize(upright, 0)
            }
            check(!cancelled.get())
            promise.resolve(mapOf("words" to words, "pdfWords" to pdfWords, "pages" to pages))
          } catch (_: Exception) {
            promise.reject(if (cancelled.get()) "COR_CANCELLED" else "COR_READ_FAILED",
              if (cancelled.get()) "Scan cancelled." else "Could not read this document. Use a clear image or an unprotected PDF of at most 5 pages and 20 MB, or enter classes manually.", null)
          } finally {
            recognizer?.close(); temporary?.delete()
            // Delete only picker-created cache copies; original gallery/document files remain untouched.
            try {
              discardPickerCopy(uri)
            } catch (_: Exception) { /* No paths or document contents are logged. */ }
            busy.set(false)
          }
        }
      }
    }
    OnDestroy { cancelled.set(true); executor.shutdownNow() }
  }
}
