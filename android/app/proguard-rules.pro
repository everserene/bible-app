# Keep JavascriptInterface bridge methods intact under R8 minification
-keepclassmembers class com.everserene.meditation.MainActivity$AndroidNativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*
