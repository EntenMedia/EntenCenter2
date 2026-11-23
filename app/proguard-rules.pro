# EntenCenter Android ProGuard / R8 Regeln
-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod
-keepattributes RuntimeVisibleAnnotations, RuntimeInvisibleAnnotations

# Kotlinx Serialization & Coroutines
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
-keepclassmembers class * {
    @kotlinx.serialization.Serializable <fields>;
}
-dontwarn kotlinx.coroutines.**

# Firebase AI & App Check
-keep class com.google.firebase.ai.** { *; }
-keep class com.google.firebase.appcheck.** { *; }

# Ktor Client & SLF4J (transitive via firebase-ai)
-keep class io.ktor.** { *; }
-keep class org.slf4j.** { *; }
-dontwarn io.ktor.**
-dontwarn org.slf4j.**
-dontwarn javax.naming.**
-dontwarn java.lang.management.**
-dontwarn sun.misc.**
-dontwarn org.codehaus.mojo.**
-dontwarn dalvik.system.**

# Native NAS / FRITZ!Box / Vault / Cast Helpers
-keepclassmembers class de.entencenter.app.MainActivity {
    public *;
}
-keep class de.entencenter.app.FritzBoxSessionHelper { *; }
-keep class de.entencenter.app.FritzBoxSessionHelper$* { *; }
-keep class de.entencenter.app.NasProtocolProbeHelper { *; }
-keep class de.entencenter.app.NasProtocolProbeHelper$* { *; }
-keep class de.entencenter.app.SecureVaultHelper { *; }
-keep class de.entencenter.app.ChromecastBridgeHelper { *; }
-keep class de.entencenter.app.network.** { *; }
