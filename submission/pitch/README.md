# Editable pitch source

Edit the text and order of the nine slides in [index.html](index.html). [pitch.css](pitch.css) controls the 16:9 layout. App screenshots are local files in the assets folder. Open the HTML file in a desktop browser to view it directly.

To recapture the screenshots from the running application and rebuild the PDF, install the development dependencies and Chromium, start the app on localhost port 8080, and run this from the repository root:

~~~sh
node submission/render-pitch.mjs http://localhost:8080
~~~

Set ROZHISAB_CHROME_CHANNEL=chrome in the shell to use installed Chrome. The screenshot flow uses the labelled demo workspace and the text pathway. It does not simulate a live voice demonstration.
