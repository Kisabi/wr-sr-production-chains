import { render } from "preact";
import "./styles/theme.css";
import "./styles/app.css";
import { App } from "./ui/components/App";
import { loadSaved } from "./ui/storage";
import { applyTheme } from "./ui/theme";

const saved = loadSaved();
// Тема — до первой отрисовки, чтобы не мигала.
applyTheme(saved.theme ?? "system");
render(<App saved={saved} />, document.getElementById("app")!);
