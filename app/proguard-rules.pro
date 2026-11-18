# EntenCenter Android ProGuard / R8 Regeln
-keepattributes JavascriptInterface, *Annotation*
-keepclassmembers class de.entencenter.app.MainActivity {
    public *;
}
-keep class de.entencenter.app.MainActivity$AndroidBridge {
    *;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
