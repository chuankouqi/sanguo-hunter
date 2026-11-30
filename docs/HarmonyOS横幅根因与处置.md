# 微信开发者工具「HarmonyOS 接口提示」横幅 —— 根因与处置

## 现象

调试器 Console 里出现黄色横幅：

> 小程序基础库从 3.7.0 起正式支持 HarmonyOS 平台，开发者可通过 `wx.getDeviceInfo()`
> 判断平台进行兼容处理……

右上角出现 ⚠️1 徽标。

## 结论：只有 `wx.getDeviceInfo()` 会触发

以下结论均来自对本机 DevTools（`v2.02.2609250`）与基础库（`3.18.0`）的源码取证。

### 1. 横幅由 `invoke()` 拦截器打出

`app.asar` → `js/extensions/appservice/index.js`：

```js
const L = (__devtoolsConfig?.bbsConfig || []).filter(e => "api" === e.config?.type);

// ...在 invoke(apiName, params, cb) 内：
if ("api" === o?.type && o.match === apiName) {   // ← 桥接名精确相等
  let ok = true;
  for (const s of o.scope)
    "parameter" === s.conditionMatchType && (matchParam(params, s) || (ok = false));
  ok && (console.group("接口提示"), console.warn(explanation), console.groupEnd());
}
```

要点：

- 规则类型必须是 `type:"api"`；
- `config.match` 与**被调用的桥接名**精确相等；
- `scope` 里 `conditionMatchType:"parameter"` 会再校验入参。

规则表由服务端下发：`https://wxardm.weixin.qq.com/wxa-dev-logic/idelogconfig`
（本地 `app.asar` 只有 12 条 `type:"log"` 的兜底规则，HarmonyOS 那条是远端下发的 `type:"api"` 规则。）

### 2. 基础库把 `wx.getDeviceInfo()` 实现为 `getSystemInfo`

`WeappVendor/3.18.0.wxvpkg` 模块 3856：

```js
c = () => {
  ...
  else (0, i.k9)("getSystemInfo", { type: "deviceInfo", success(e){ delete (s=e).errMsg } });
  s && (0, r.aG)(s)
}
```

`k9` 即 `WeixinJSBridge.invoke` —— 桥接名 `"getSystemInfo"`、入参 `type:"deviceInfo"`，
与规则完全吻合 → **命中**。

### 3. `wx.getSystemInfoSync()` / `wx.getWindowInfo()` 不会命中

DevTools 模拟器对这两个 API 做了本地接管（`appservice/index.js` 模块 3742）：

```js
t.getSystemInfoSync = d,
t.getSystemInfo     = function (e, t, n) { return d(0, t, n) }
```

`d()` 走 `APPSERVICE_SDK_DEVICE_ACTION` 消息通道取缓存，**不经过 `invoke()`**，
所以不会被规则检查命中。

> 补充：基础库自身的 `getSystemInfoSync` 实现内部确实也会取 `type:"deviceInfo"`，
> 但在 DevTools 里该路径被上述本地实现覆盖，不会走到。

### 4. 没有开关可以关掉横幅

`logHandleInSimulator: !0` 在 `app.asar` 中硬编码为 `true`，无配置可关。
`notification.bbs` / `toolbar.config.bbs` 分别是桌面通知与「开发者社区」入口，均不控制横幅。

**唯一出路是代码层不调用 `wx.getDeviceInfo()`。**

## 本项目处置

`utils/device.js` 全程改用 `wx.getSystemInfoSync()` / `wx.getWindowInfo()`。

回归检查：`tools/ohos_banner_guard.js`

```bash
cd sanguo-hunter && node ../tools/ohos_banner_guard.js
```

它会扫描全部源码（剥离注释后匹配），确保：

- 没有任何 `wx.getDeviceInfo()` 调用；
- 也没有 `wx.getSystemInfo()`（异步版，基础库内部同样取 `type:"deviceInfo"`）。

## 关于「总是打开旧项目」

DevTools 的「最近项目」列表（`WeappLocalData/ls_a4f9aaa22258bdb97cedb4f405a7f805.json`）
原本只有 `pixel-plane-game` 和一个无效的父目录，导致每次启动都落到旧项目。

修复：`tools/fix_devtools_env.js` 把 `sanguo-hunter` 置于首位并移除无效项
（需在 IDE 退出状态下运行）。
