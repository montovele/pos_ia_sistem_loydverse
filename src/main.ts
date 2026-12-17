import { createApp } from "vue";
import App from "./App.vue";
import { installApplicationErrorReporting } from "./app-error-logger";
import "./styles.css";

const app = createApp(App);
installApplicationErrorReporting(app);
app.mount("#app");

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
      console.error("No se pudo registrar la aplicación offline.", error);
    });
  });
}
