import { mount } from "svelte";
import App from "./App.svelte";
import { initialize } from "./core";
const target = document.getElementById("app")!;
initialize()
  .then(() => mount(App, { target }))
  .catch((error) => {
    target.setAttribute("role", "alert");
    target.textContent = "couldn’t open humm · " + error;
  });
