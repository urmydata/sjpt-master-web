import { buildLabel } from "./build.js?v=__BUILD_SHA__";
import { boot } from "./ui.js?v=__BUILD_SHA__";

const stamp = document.getElementById("build-stamp");
if (stamp) stamp.textContent = `빌드 ${buildLabel()}`;
boot(document);
