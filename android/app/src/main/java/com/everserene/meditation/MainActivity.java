package com.everserene.meditation;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.OutputStream;
import java.util.ArrayList;

public class MainActivity extends AppCompatActivity {

    private static final String APP_ASSET_BASE = "https://appassets.androidplatform.net/assets/www/";

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private SpeechRecognizer speechRecognizer;
    private boolean pendingVoiceAfterPermission = false;
    private ValueCallback<Uri[]> fileChooserCallback;

    private final ActivityResultLauncher<String> micPermissionLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> {
                if (granted && pendingVoiceAfterPermission) {
                    pendingVoiceAfterPermission = false;
                    startNativeSpeechRecognizer();
                } else {
                    pendingVoiceAfterPermission = false;
                    dispatchJs("window.__onAndroidVoiceError && window.__onAndroidVoiceError("
                            + JSONObject.quote("마이크 권한이 필요합니다. 앱 설정에서 마이크 권한을 허용해 주세요.") + ")");
                }
            });

    private final ActivityResultLauncher<Intent> filePickerLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (fileChooserCallback == null) return;
                Uri[] uris = null;
                if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                    Intent data = result.getData();
                    if (data.getClipData() != null) {
                        int count = data.getClipData().getItemCount();
                        uris = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            uris[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        uris = new Uri[]{data.getData()};
                    }
                }
                fileChooserCallback.onReceiveValue(uris);
                fileChooserCallback = null;
            });

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView = new WebView(this);
        setContentView(webView);

        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(true);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);

        webView.addJavascriptInterface(new AndroidNativeBridge(), "AndroidNativeBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (url == null) return false;
                String host = url.getHost();
                if ("appassets.androidplatform.net".equals(host)) {
                    return false;
                }
                try {
                    Intent external = new Intent(Intent.ACTION_VIEW, url);
                    startActivity(external);
                } catch (Exception ignored) {
                    // Ignore missing browser handler
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> request.grant(request.getResources()));
            }

            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
            ) {
                if (fileChooserCallback != null) {
                    fileChooserCallback.onReceiveValue(null);
                }
                fileChooserCallback = filePathCallback;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    filePickerLauncher.launch(intent);
                    return true;
                } catch (Exception e) {
                    fileChooserCallback = null;
                    return false;
                }
            }
        });

        // Hardware/Gesture Back walks in-app modals & meditation steps first, then moves cleanly to background!
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView == null) {
                    moveTaskToBack(true);
                    return;
                }
                webView.evaluateJavascript(
                        "(function(){return window.__handleAndroidBack ? window.__handleAndroidBack() : 'root';})()",
                        value -> {
                            if (value == null || !value.contains("handled")) {
                                moveTaskToBack(true);
                            }
                        }
                );
            }
        });

        loadInitialUrl(getIntent());
    }

    @Override
    protected void onNewIntent(@NonNull Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        loadInitialUrl(intent);
    }

    private void loadInitialUrl(@Nullable Intent intent) {
        String query = "";
        if (intent != null && intent.getData() != null) {
            String rawQuery = intent.getData().getEncodedQuery();
            if (rawQuery != null && !rawQuery.isEmpty()) {
                query = "?" + rawQuery;
            }
        }
        webView.loadUrl(APP_ASSET_BASE + "index.html" + query);
    }

    private void dispatchJs(String script) {
        if (webView == null) return;
        runOnUiThread(() -> webView.evaluateJavascript(script, null));
    }

    private void startNativeSpeechRecognizer() {
        runOnUiThread(() -> {
            if (!SpeechRecognizer.isRecognitionAvailable(this)) {
                dispatchJs("window.__onAndroidVoiceError && window.__onAndroidVoiceError("
                        + JSONObject.quote("이 기기에서 음성 인식 서비스를 찾을 수 없습니다. 키보드 마이크나 글로 입력해 주세요.") + ")");
                return;
            }
            stopNativeSpeechRecognizerInternal();
            try {
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
                speechRecognizer.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) {}
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}
                    @Override public void onEndOfSpeech() {}

                    @Override
                    public void onPartialResults(Bundle partialResults) {
                        ArrayList<String> list = partialResults != null
                                ? partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                                : null;
                        if (list != null && !list.isEmpty()) {
                            dispatchJs("window.__onAndroidVoicePartial && window.__onAndroidVoicePartial("
                                    + JSONObject.quote(list.get(0)) + ")");
                        }
                    }

                    @Override
                    public void onResults(Bundle results) {
                        ArrayList<String> list = results != null
                                ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                                : null;
                        if (list != null && !list.isEmpty()) {
                            dispatchJs("window.__onAndroidVoiceFinal && window.__onAndroidVoiceFinal("
                                    + JSONObject.quote(list.get(0)) + ")");
                        }
                        dispatchJs("window.__onAndroidVoiceEnd && window.__onAndroidVoiceEnd()");
                    }

                    @Override
                    public void onError(int error) {
                        if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                            dispatchJs("window.__onAndroidVoiceEnd && window.__onAndroidVoiceEnd()");
                            return;
                        }
                        String msg = error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS
                                ? "마이크 권한이 필요합니다."
                                : "음성 인식이 일시 중단되었습니다. 다시 누르거나 글로 입력해 주세요.";
                        dispatchJs("window.__onAndroidVoiceError && window.__onAndroidVoiceError("
                                + JSONObject.quote(msg) + ")");
                    }

                    @Override public void onEvent(int eventType, Bundle params) {}
                });

                Intent recIntent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                recIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                recIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ko-KR");
                recIntent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                recIntent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                speechRecognizer.startListening(recIntent);
            } catch (Exception e) {
                dispatchJs("window.__onAndroidVoiceError && window.__onAndroidVoiceError("
                        + JSONObject.quote("음성 인식을 시작하지 못했습니다. 글로 입력해 주세요.") + ")");
            }
        });
    }

    private void stopNativeSpeechRecognizerInternal() {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.stopListening();
                speechRecognizer.cancel();
                speechRecognizer.destroy();
            } catch (Exception ignored) {
                // Ignore
            }
            speechRecognizer = null;
        }
    }

    @Override
    protected void onDestroy() {
        stopNativeSpeechRecognizerInternal();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class AndroidNativeBridge {

        @JavascriptInterface
        public void startVoiceRecognition() {
            runOnUiThread(() -> {
                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                        == PackageManager.PERMISSION_GRANTED) {
                    startNativeSpeechRecognizer();
                } else {
                    pendingVoiceAfterPermission = true;
                    micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO);
                }
            });
        }

        @JavascriptInterface
        public void stopVoiceRecognition() {
            runOnUiThread(MainActivity.this::stopNativeSpeechRecognizerInternal);
        }

        @JavascriptInterface
        public void shareText(String title, String text) {
            runOnUiThread(() -> {
                try {
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    sendIntent.setType("text/plain");
                    if (title != null && !title.isEmpty()) {
                        sendIntent.putExtra(Intent.EXTRA_SUBJECT, title);
                    }
                    sendIntent.putExtra(Intent.EXTRA_TEXT, text != null ? text : "");
                    startActivity(Intent.createChooser(sendIntent, title != null ? title : "묵상 나누기"));
                } catch (Exception ignored) {
                    // Ignore
                }
            });
        }

        @JavascriptInterface
        public boolean savePngDataUrl(String dataUrl, String filename) {
            if (dataUrl == null || !dataUrl.contains(",")) return false;
            try {
                String base64 = dataUrl.substring(dataUrl.indexOf(',') + 1);
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String safeName = (filename == null || filename.trim().isEmpty())
                        ? "meditation_card_" + System.currentTimeMillis() + ".png"
                        : filename.trim();

                ContentResolver resolver = getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/함께묵상");
                    values.put(MediaStore.Images.Media.IS_PENDING, 1);
                }

                Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return false;
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) return false;
                    out.write(bytes);
                    out.flush();
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.Images.Media.IS_PENDING, 0);
                    resolver.update(uri, done, null, null);
                }
                return true;
            } catch (Exception e) {
                return false;
            }
        }
    }
}
