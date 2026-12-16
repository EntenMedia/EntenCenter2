# EntenCenter Android ProGuard / R8 Regeln
-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod, JavascriptInterface

-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# WebView JS-Bridge & Manifest-Komponenten schützen
-keep class de.entencenter.app.MainActivity {
    public <init>();
}
-keep class de.entencenter.app.MainActivity$EntenCenterAndroidBridge
-keepclassmembers class de.entencenter.app.MainActivity$EntenCenterAndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class de.entencenter.app.widget.*Provider {
    public <init>();
}

# App Startup, Room & WorkManager im R8 Full-Mode (AGP 8+/9+) per gezielter Reflection-Regeln schützen
-keep class * implements androidx.startup.Initializer {
    public <init>();
    <init>(...);
}
-keep class * extends androidx.room.RoomDatabase {
    public <init>();
    <init>(...);
}
-keepclassmembers class * extends androidx.room.RoomDatabase {
    public <init>();
    <init>(...);
}
-keep class androidx.work.impl.WorkDatabase_Impl {
    public <init>();
    <init>(...);
}
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keep class * extends androidx.work.InputMerger {
    public <init>();
}
-keep class * implements androidx.savedstate.SavedStateRegistry$AutoRecreated {
    public <init>();
}

# Media3 & NextLib FFmpeg Software-Decoder im Release-Build schützen
-keep class androidx.media3.decoder.** { *; }
-keep class androidx.media3.decoder.SimpleDecoderOutputBuffer { *; }
-keep class io.github.anilbeesetti.nextlib.media3ext.** { *; }
-dontwarn io.github.anilbeesetti.nextlib.media3ext.**
