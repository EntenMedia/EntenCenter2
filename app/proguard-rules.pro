# EntenCenter Android ProGuard / R8 Regeln
-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod

# Kotlinx Serialization
-keepattributes RuntimeVisibleAnnotations, RuntimeInvisibleAnnotations
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class de.entencenter.app.model.**$$serializer { *; }
-keepclassmembers class de.entencenter.app.model.** {
    *** Companion;
}

# Native NAS / FRITZ!Box / Vault Helpers & WebView Bridge
-keepattributes JavascriptInterface, *Annotation*
-keepclassmembers class de.entencenter.app.MainActivity {
    public *;
}
-keep class de.entencenter.app.MainActivity$AndroidBridge { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class de.entencenter.app.FritzBoxSessionHelper { *; }
-keep class de.entencenter.app.FritzBoxSessionHelper$* { *; }
-keep class de.entencenter.app.NasProtocolProbeHelper { *; }
-keep class de.entencenter.app.NasProtocolProbeHelper$* { *; }
-keep class de.entencenter.app.SecureVaultHelper { *; }
-keep class de.entencenter.app.ChromecastBridgeHelper { *; }
