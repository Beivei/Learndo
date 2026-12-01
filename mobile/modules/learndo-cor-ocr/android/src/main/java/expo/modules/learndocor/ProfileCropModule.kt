package expo.modules.learndocor

import android.graphics.*
import android.media.ExifInterface
import android.net.Uri
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import kotlin.math.max

class ProfileCropModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LearnDOProfileCrop")
    AsyncFunction("render") { uri: String, slot: String, zoom: Double, x: Double, y: Double ->
      require(zoom in 1.0..3.0 && x in 0.0..1.0 && y in 0.0..1.0)
      val source = Uri.parse(uri)
      require(source.scheme == "content")
      val resolver = requireNotNull(appContext.reactContext).contentResolver
      val bytes = requireNotNull(resolver.openInputStream(source)).use { stream ->
        val out = ByteArrayOutputStream()
        val buffer = ByteArray(16 * 1024)
        while (true) {
          val n = stream.read(buffer)
          if (n < 0) break
          require(out.size() + n <= 8 * 1024 * 1024)
          out.write(buffer, 0, n)
        }
        out.toByteArray()
      }
      val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
      require(opts.outMimeType in listOf("image/jpeg", "image/png", "image/webp"))
      require(opts.outWidth in 1..16384 && opts.outHeight in 1..16384)
      opts.inJustDecodeBounds = false
      opts.inSampleSize = 1
      while (max(opts.outWidth, opts.outHeight) / opts.inSampleSize > 2048) opts.inSampleSize *= 2
      val decoded = requireNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts))
      val orientation = runCatching { ExifInterface(bytes.inputStream()).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) }.getOrDefault(1)
      val matrix = Matrix()
      when (orientation) {
        2 -> matrix.setScale(-1f, 1f)
        3 -> matrix.setRotate(180f)
        4 -> matrix.setScale(1f, -1f)
        5 -> { matrix.setRotate(90f); matrix.postScale(-1f, 1f) }
        6 -> matrix.setRotate(90f)
        7 -> { matrix.setRotate(-90f); matrix.postScale(-1f, 1f) }
        8 -> matrix.setRotate(-90f)
      }
      val src = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
      if (src !== decoded) decoded.recycle()
      val (w,h) = when (slot) {
        "banner" -> 480 to 160
        "profileBall" -> 192 to 192
        else -> error("Invalid image slot")
      }
      val target = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(target)
      canvas.drawColor(Color.WHITE)
      val scale = max(w.toFloat()/src.width, h.toFloat()/src.height) * zoom.toFloat()
      val left = (w - src.width * scale) * x.toFloat()
      val top = (h - src.height * scale) * y.toFloat()
      canvas.drawBitmap(src, null, RectF(left, top, left + src.width*scale, top + src.height*scale), Paint(Paint.FILTER_BITMAP_FLAG))
      src.recycle()
      val pixels = IntArray(w*h)
      target.getPixels(pixels, 0, w, 0, 0, w, h)
      val rgb = ByteArray(w*h*3)
      pixels.forEachIndexed { i, color ->
        rgb[i*3] = Color.red(color).toByte()
        rgb[i*3+1] = Color.green(color).toByte()
        rgb[i*3+2] = Color.blue(color).toByte()
      }
      val png = ByteArrayOutputStream()
      check(target.compress(Bitmap.CompressFormat.PNG, 100, png))
      target.recycle()
      mapOf("pixels" to Base64.encodeToString(rgb, Base64.NO_WRAP),
        "png" to Base64.encodeToString(png.toByteArray(), Base64.NO_WRAP),
        "digest" to MessageDigest.getInstance("SHA-256").digest(rgb).joinToString("") { "%02X".format(it) })
    }
  }
}
