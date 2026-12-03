import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// O site fica em https://USUARIO.github.io/NOME-DO-REPOSITORIO/
// No GitHub Actions, BASE_PATH vem do nome do repositório.
const base = process.env.BASE_PATH || "/conferencia-provas/";

export default defineConfig({
  base,
  build: {
    rollupOptions: {
      input: {
        conferencia: fileURLToPath(new URL("./index.html", import.meta.url)),
        admin: fileURLToPath(new URL("./admin/index.html", import.meta.url))
      }
    }
  }
});
