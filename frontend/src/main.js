import { createApp } from "vue";
import App from "./App.vue";
import "./style.css";
import { iniciarDemo } from "./demo/session";
import { iniciarPWA } from "./pwa";

iniciarDemo(); // antes de cualquier petición
iniciarPWA();

createApp(App).mount("#app");
