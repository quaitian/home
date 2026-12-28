# مضى

يوميات أندرويد تحسب ما مضى على كل حدث. الحفظ في Google Drive وحده، والمسودات وحدها تبقى على الهاتف حتى تُرفع.

- `app/src/main/assets`: الواجهة. القالب في `index.html`، وحالتها في `app.js`، وحساب الزمن والكشيدة في `time.js`، ومحرّك القالب في `view.js`.
- `app/src/main/java`: ‏`Drive` عميل Drive API، و`Media` الصور والفيديو، و`MainActivity` النافذة والحساب والمسودات.
- في Drive: مجلد «مضى»، فيه `yawmiyat.json` لكل النصوص وملف مستقل لكل صورة أو فيديو. الصلاحية `drive.file`: لا يرى التطبيق إلا ما أنشأه.

## البناء

يلزم Android SDK 35 و Java 17 أو أحدث. التوقيع من `keystore.properties` (خارج المستودع):

```
storeFile=/path/mada.jks
storePassword=…
keyAlias=mada
keyPassword=…
```

    gradle assembleRelease

كل تحديث يجب أن يُوقَّع بالمفتاح نفسه، ومعه زيادة `versionCode`.

## Google Cloud

الدخول يحتاج عميل OAuth من نوع Android، باسم الحزمة `io.github.quaitian.mada` وبصمة SHA-1 لمفتاح التوقيع، مع تفعيل Google Drive API. لا يوضع أي مفتاح داخل التطبيق.

## الاختبارات

    node tests/ui.js                      # الواجهة في Chromium (يلزم playwright)
    node tests/fake-drive.js 8099         # خادم Drive وهمي
    javac -cp json.jar -d out app/src/main/java/io/github/quaitian/mada/Drive.java tests/DriveTest.java
    java -Dstdout.encoding=UTF-8 -cp json.jar:out io.github.quaitian.mada.DriveTest http://127.0.0.1:8099

`json.jar` هو `org.json:json`. ونسخة debug تقبل الخادم الوهمي: `adb shell am start -n io.github.quaitian.mada/.MainActivity --es drive http://10.0.2.2:8099`
