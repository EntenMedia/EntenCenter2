# EntenCenter Android ProGuard / R8 Regeln
-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod, JavascriptInterface

-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Native NAS / FRITZ!Box / Vault / Cast Helpers & WebView Bridge
-keep class de.entencenter.app.MainActivity { *; }
-keep class de.entencenter.app.MainActivity$* { *; }
-keep class de.entencenter.app.MainActivity$EntenCenterAndroidBridge { *; }
-keepclassmembers class de.entencenter.app.MainActivity$EntenCenterAndroidBridge { *; }
-keep class de.entencenter.app.FritzBoxSessionHelper { *; }
-keep class de.entencenter.app.FritzBoxSessionHelper$* { *; }
-keep class de.entencenter.app.NasProtocolProbeHelper { *; }
-keep class de.entencenter.app.NasProtocolProbeHelper$* { *; }
-keep class de.entencenter.app.SecureVaultHelper { *; }
-keep class de.entencenter.app.ChromecastBridgeHelper { *; }
-keep class de.entencenter.app.ChromecastBridgeHelper$* { *; }
-keep class de.entencenter.app.LocalMediaProxyServer { *; }
-keep class de.entencenter.app.LocalMediaProxyServer$* { *; }
-keep class de.entencenter.app.NetworkToolsHelper { *; }
-keep class de.entencenter.app.NetworkToolsHelper$* { *; }
-keep class de.entencenter.app.widget.** { *; }
-keep class de.entencenter.app.GoogleTvHomeSyncWorker { *; }
-keep class de.entencenter.app.GoogleTvHomeSyncWorker$* { *; }
-keep class de.entencenter.app.TvContinueWatchingAdapter { *; }
-keep class de.entencenter.app.TvContractWatchNextAdapter { *; }
-keep class de.entencenter.app.TvContractWatchNextAdapter$* { *; }

# Media3 & NextLib FFmpeg Software-Decoder im Release-Build schützen
-keep class androidx.media3.decoder.** { *; }
-keep class androidx.media3.decoder.SimpleDecoderOutputBuffer { *; }
-keep class io.github.anilbeesetti.nextlib.media3ext.** { *; }
-dontwarn io.github.anilbeesetti.nextlib.media3ext.**
