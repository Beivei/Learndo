package expo.modules.learndocor

import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.util.Base64
import androidx.core.content.FileProvider
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.io.File

class GroupAttachmentFileProvider : FileProvider()

class GroupAttachmentModule : Module() {
  private val maxBytes = 5 * 1024 * 1024
  private val extensions = mapOf(
    "image/jpeg" to ".jpg",
    "image/png" to ".png",
    "video/mp4" to ".mp4",
    "application/pdf" to ".pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document" to ".docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" to ".xlsx"
  )

  override fun definition() = ModuleDefinition {
    Name("LearnDOGroupAttachments")
    AsyncFunction("readPickedFile") { value: String ->
      val uri = Uri.parse(value)
      require(uri.scheme == "content" && !uri.authority.isNullOrBlank())
      val context = requireNotNull(appContext.reactContext)
      require(uri.authority != context.packageName + ".groupAttachments")
      val bytes = requireNotNull(context.contentResolver.openInputStream(uri)).use { input ->
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(16 * 1024)
        while (true) {
          val count = input.read(buffer)
          if (count < 0) break
          require(output.size() + count <= maxBytes)
          output.write(buffer, 0, count)
        }
        require(output.size() > 0)
        output.toByteArray()
      }
      Base64.encodeToString(bytes, Base64.NO_WRAP)
    }

    AsyncFunction("openDownloadedFile") { payload: String, mime: String ->
      val extension = requireNotNull(extensions[mime])
      require(payload.length <= (maxBytes + 2) / 3 * 4)
      val bytes = Base64.decode(payload, Base64.NO_WRAP)
      require(bytes.size in 1..maxBytes)
      val activity = requireNotNull(appContext.currentActivity)
      val cache = File(activity.cacheDir, "group-attachment-view")
      check(cache.isDirectory || cache.mkdir())
      val cutoff = System.currentTimeMillis() - 15 * 60 * 1000L
      cache.listFiles()?.forEach { if (it.isFile && it.lastModified() < cutoff) it.delete() }
      val output = File.createTempFile("attachment-", extension, cache)
      try {
        output.writeBytes(bytes)
        val uri = FileProvider.getUriForFile(activity, activity.packageName + ".groupAttachments", output)
        val view = Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime)
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        view.clipData = ClipData.newRawUri("LearnDO task attachment", uri)
        activity.startActivity(Intent.createChooser(view, "Open task attachment"))
      } catch (error: Exception) {
        output.delete()
        throw error
      }
    }
  }
}
