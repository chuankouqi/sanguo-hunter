/**
 * 三国猎人 · 小程序入口
 * ------------------------------------------------------------------
 * 启动时统一探测设备与平台信息（重点是 HarmonyOS 兼容），
 * 通过 app.globalData.device 供各页面读取。
 */
var Device = require('./utils/device.js');

App({
  globalData: {
    version: '1.0.0',
    gameName: '三国猎人',
    // 平台信息，启动后填充
    device: null,
    // 顶部安全区偏移（rpx），供固定顶栏避让状态栏
    topInset: 0,
    // 底部安全区偏移（rpx）
    bottomInset: 0
  },

  onLaunch: function () {
    this.detectEnv();
  },

  /**
   * 探测平台并输出结构化环境信息
   */
  detectEnv: function () {
    var d = Device.detect();
    this.globalData.device = d;
    this.globalData.topInset = Device.topInset(d);
    this.globalData.bottomInset = Device.bottomInset(d);

    var platformName = d.platform;
    if (d.isHarmonySimulated) platformName = 'devtools(模拟鸿蒙)';
    else if (d.isOhosPhone) platformName = 'HarmonyOS';
    else if (d.isOhosPC) platformName = 'HarmonyOS PC';

    console.log(
      '[三国猎人] 启动 · 平台: ' + platformName +
      ' · 系统: ' + (d.system || '-') +
      ' · 基础库: ' + (d.sdkVersion || '-') +
      ' · 设备: ' + (d.brand || '-') + ' ' + (d.model || '')
    );

    // HarmonyOS 专项提示：基础库 3.7.0+ 起正式支持，这里做一次能力自检
    if (d.isOhos) {
      console.log(
        '[三国猎人] 检测到 HarmonyOS 环境，已启用鸿蒙兼容分支' +
        ' · ArkWeb内核: ' + (d.isArkWeb ? '是' : '否') +
        ' · 顶部避让: ' + this.globalData.topInset + 'rpx'
      );
    }
  }
});
