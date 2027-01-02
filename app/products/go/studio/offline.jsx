import { createRoot } from "react-dom/client";
import Studio from "./Studio";
import items from "../../../../go-assets/catalog.json";
createRoot(document.getElementById("app")).render(
  <Studio items={items} revision={0} />,
);
