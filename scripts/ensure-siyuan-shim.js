import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const siyuanDir = path.resolve(__dirname, "../node_modules/siyuan");
const siyuanPkgPath = path.join(siyuanDir, "package.json");
const siyuanIndexPath = path.join(siyuanDir, "index.js");

if (fs.existsSync(siyuanPkgPath)) {
    try {
        const pkg = JSON.parse(fs.readFileSync(siyuanPkgPath, "utf-8"));
        let updated = false;
        if (!pkg.main) {
            pkg.main = "./index.js";
            updated = true;
        }
        if (!pkg.exports) {
            pkg.exports = {
                ".": {
                    "types": "./siyuan.d.ts",
                    "default": "./index.js"
                }
            };
            updated = true;
        }
        if (updated) {
            fs.writeFileSync(siyuanPkgPath, JSON.stringify(pkg, null, 2), "utf-8");
        }
        if (!fs.existsSync(siyuanIndexPath)) {
            const indexContent = `// Node.js test environment shim for siyuan
export const fetchSyncPost = globalThis.fetchSyncPost || (async () => ({ code: 0, data: null }));
export const fetchPost = globalThis.fetchPost || ((url, data, cb) => cb && cb({ code: 0, data: null }));
export const openTab = () => {};
export const openMobileFileById = () => {};
export const showMessage = () => {};
export const confirm = () => {};
export const Dialog = class {};
export const Menu = class {};
export const Protyle = class {};
export const Plugin = class {};
export const App = class {};
export const Constants = {};
export const getFrontend = () => "desktop";
export default {};
`;
            fs.writeFileSync(siyuanIndexPath, indexContent, "utf-8");
        }
    } catch (e) {
        // 容错处理
    }
}
