# EntenCenter Android ProGuard / R8 Regeln
-keepclassmembers class de.entencenter.app.MainActivity {
    public *;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
