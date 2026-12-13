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

# App Startup, Room & WorkManager im R8 Full-Mode (AGP 8+/9+) schützen
# Ohne explizite <init>-Regeln entfernt R8 Full-Mode per Reflection geladene Konstruktoren (z.B. WorkDatabase_Impl.<init>()).
-keep class androidx.startup.** {
    public <init>(...);
    <init>(...);
    *;
}
-keep class * implements androidx.startup.Initializer {
    public <init>();
    <init>(...);
    *;
}
-keep class androidx.room.RoomDatabase {
    public <init>(...);
    <init>(...);
    *;
}
-keep class * extends androidx.room.RoomDatabase {
    public <init>();
    <init>(...);
    *;
}
-keepclassmembers class * extends androidx.room.RoomDatabase {
    public <init>();
    <init>(...);
    *;
}
-keep class androidx.room.** { *; }
-keep class androidx.sqlite.db.** { *; }
-keep class androidx.work.impl.WorkDatabase_Impl {
    public <init>();
    <init>(...);
    *;
}
-keep class androidx.work.** {
    public <init>(...);
    <init>(...);
    *;
}
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
    *;
}
-keep class * extends androidx.work.InputMerger {
    public <init>();
    *;
}
-keep class * implements androidx.savedstate.SavedStateRegistry$AutoRecreated {
    public <init>();
    *;
}
-keep class androidx.tvprovider.** { *; }

# Media3 & NextLib FFmpeg Software-Decoder im Release-Build schützen
-keep class androidx.media3.decoder.** { *; }
-keep class androidx.media3.decoder.SimpleDecoderOutputBuffer { *; }
-keep class io.github.anilbeesetti.nextlib.media3ext.** { *; }
-dontwarn io.github.anilbeesetti.nextlib.media3ext.**
