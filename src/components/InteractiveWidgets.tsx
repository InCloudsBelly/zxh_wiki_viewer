"use client";

import { useState, useMemo, useEffect } from "react";
import {
  Sliders,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Layers,
  CheckCircle2,
  AlertTriangle,
  XCircle,
} from "lucide-react";

/* ─── 1. VSM 完整 HTML 交互沙盒嵌入（复用校准后的 vsm-interactive-guide.html） ─── */
export function VsmHtmlSandboxWidget({
  defaultOpen = false,
  title = "VSM 交互式可视化沙盒（虚拟页表 / Clipmap / 物理页池 / 光栅化）",
  subtitle = "显式本地预览模式：需启用 SELFOPENWIKI_ENABLE_LOCAL_INTERACTIVE_HTML=1 并在沙盒中加载。",
}: {
  defaultOpen?: boolean;
  title?: string;
  subtitle?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [tall, setTall] = useState(false);
  const [available, setAvailable] = useState<"checking" | "yes" | "no">("checking");

  useEffect(() => {
    let active = true;
    fetch("/api/interactive/vsm-interactive-guide.html", { method: "HEAD" })
      .then((res) => {
        if (active) setAvailable(res.ok ? "yes" : "no");
      })
      .catch(() => {
        if (active) setAvailable("no");
      });
    return () => {
      active = false;
    };
  }, []);

  if (available === "no") {
    return (
      <div className="my-5 px-4 py-3 rounded-xl border border-border-secondary bg-bg-secondary text-xs text-text-secondary font-sans">
        <strong className="text-text-primary">静态说明回退：</strong>
        本地外部 HTML 交互沙盒默认关闭（或资源未配置）。正文中的架构对照表、SVG 图解与 Clipmap 随包交互组件仍可正常使用；如需本地预览外部 HTML，请显式设置{" "}
        <code>SELFOPENWIKI_ENABLE_LOCAL_INTERACTIVE_HTML=1</code> 后重启本地 Viewer。
      </div>
    );
  }

  return (
    <div className="my-6 rounded-xl border border-accent-vivid/35 bg-bg-secondary overflow-hidden shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-bg-tertiary/90 border-b border-border-primary">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-accent-vivid/15 text-accent-vivid border border-accent-vivid/30 shrink-0">
            <Play className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-text-primary truncate">
              {title}
            </div>
            <div className="text-xs text-text-tertiary truncate">
              {subtitle}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={available !== "yes"}
            onClick={() => setOpen((v) => !v)}
            className="px-2.5 py-1 rounded-md text-xs font-medium bg-accent-vivid/15 text-accent-vivid border border-accent-vivid/30 hover:bg-accent-vivid/25 transition-colors cursor-pointer disabled:opacity-50"
          >
            {available === "checking"
              ? "检测沙盒中..."
              : open
              ? "收起沙盒"
              : "展开交互沙盒"}
          </button>
          {open && (
            <button
              type="button"
              onClick={() => setTall((v) => !v)}
              className="p-1.5 rounded-md text-xs bg-bg-secondary text-text-secondary hover:text-text-primary border border-border-primary cursor-pointer"
              title={tall ? "恢复标准高度" : "放大沙盒高度"}
            >
              {tall ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>
      {open && available === "yes" && (
        <div className="bg-[#0d0f14]">
          <iframe
            src="/api/interactive/vsm-interactive-guide.html"
            title="VSM Interactive Guide"
            sandbox="allow-scripts"
            className={`w-full border-0 transition-all duration-200 ${
              tall ? "h-[920px]" : "h-[680px]"
            }`}
          />
        </div>
      )}
    </div>
  );
}

/* ─── 2. VSM Clipmap 稳定层数实时滑块推演器 ─── */
export function VsmClipmapLevelWidget() {
  const [distance, setDistance] = useState(32000);
  const [baseFirst, setBaseFirst] = useState(6);
  const [maxLast, setMaxLast] = useState(18);
  const [bias, setBias] = useState(1.029817);

  const calc = useMemo(() => {
    const logDist = Math.log2(Math.max(distance, 1));
    const unbiasedLast = Math.min(maxLast, Math.max(baseFirst, Math.ceil(logDist)));
    const rawBiasedLast = Math.ceil(logDist + bias);
    const biasedLast = Math.min(maxLast, Math.max(baseFirst, rawBiasedLast));
    const naiveCount = biasedLast - baseFirst + 1;

    const baseCount = unbiasedLast - baseFirst + 1;
    const shift = Math.max(0, biasedLast - unbiasedLast);
    const shiftedFirst = Math.min(biasedLast, baseFirst + shift);
    const stableCount = biasedLast - shiftedFirst + 1;

    const countChangedNaive = naiveCount !== baseCount;
    const firstChangedStable = shiftedFirst !== baseFirst;

    return {
      logDist,
      unbiasedLast,
      biasedLast,
      baseCount,
      naiveCount,
      shift,
      shiftedFirst,
      stableCount,
      countChangedNaive,
      firstChangedStable,
    };
  }, [distance, baseFirst, maxLast, bias]);

  const levels = useMemo(() => {
    const arr: number[] = [];
    for (let i = 4; i <= 19; i++) arr.push(i);
    return arr;
  }, []);

  return (
    <div className="my-4 p-4 rounded-xl border border-accent-amber/35 bg-bg-primary/90 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-accent-amber">
          <Sliders className="w-4 h-4" />
          <span>实时交互推演：Clipmap 稳定层数平移模拟器</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setDistance(32000);
              setBaseFirst(6);
              setMaxLast(18);
              setBias(0);
            }}
            className="px-2 py-0.5 rounded text-xs bg-bg-tertiary text-text-secondary hover:text-text-primary border border-border-primary cursor-pointer"
          >
            无 Bias (0)
          </button>
          <button
            type="button"
            onClick={() => {
              setDistance(32000);
              setBaseFirst(6);
              setMaxLast(18);
              setBias(1.029817);
            }}
            className="px-2 py-0.5 rounded text-xs bg-accent-vivid/15 text-accent-vivid border border-accent-vivid/30 hover:bg-accent-vivid/25 cursor-pointer"
          >
            文档算例 (1.03)
          </button>
          <button
            type="button"
            onClick={() => {
              setDistance(32000);
              setBaseFirst(6);
              setMaxLast(18);
              setBias(3.0);
            }}
            className="px-2 py-0.5 rounded text-xs bg-bg-tertiary text-text-secondary hover:text-text-primary border border-border-primary cursor-pointer"
          >
            高 Bias 触顶 (3.0)
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4 text-xs">
        <label className="p-2.5 rounded-lg bg-bg-secondary border border-border-primary">
          <div className="flex justify-between text-text-secondary mb-1">
            <span>Distance (cm)</span>
            <span className="font-mono text-text-primary">{distance}</span>
          </div>
          <input
            type="range"
            min={4000}
            max={128000}
            step={2000}
            value={distance}
            onChange={(e) => setDistance(Number(e.target.value))}
            className="w-full accent-[var(--accent-vivid)] cursor-pointer"
          />
          <div className="text-[11px] text-text-tertiary mt-1 font-mono">
            log2(D) = {calc.logDist.toFixed(3)} → UnbiasedLast = {calc.unbiasedLast}
          </div>
        </label>

        <label className="p-2.5 rounded-lg bg-bg-secondary border border-border-primary">
          <div className="flex justify-between text-text-secondary mb-1">
            <span>Resolution Bias</span>
            <span className="font-mono text-accent-vivid">{bias.toFixed(3)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={4}
            step={0.05}
            value={bias}
            onChange={(e) => setBias(Number(e.target.value))}
            className="w-full accent-[var(--accent-vivid)] cursor-pointer"
          />
          <div className="text-[11px] text-text-tertiary mt-1 font-mono">
            BiasedLast = min({maxLast}, ceil({(calc.logDist + bias).toFixed(2)})) = {calc.biasedLast}
          </div>
        </label>

        <label className="p-2.5 rounded-lg bg-bg-secondary border border-border-primary">
          <div className="flex justify-between text-text-secondary mb-1">
            <span>初始 FirstLevel / 上限</span>
            <span className="font-mono text-text-primary">
              {baseFirst} / {maxLast}
            </span>
          </div>
          <input
            type="range"
            min={4}
            max={10}
            step={1}
            value={baseFirst}
            onChange={(e) => setBaseFirst(Number(e.target.value))}
            className="w-full accent-[var(--accent-vivid)] cursor-pointer"
          />
          <div className="text-[11px] text-text-tertiary mt-1 font-mono">
            Shift = {calc.biasedLast} - {calc.unbiasedLast} = +{calc.shift}
          </div>
        </label>
      </div>

      {/* Visual comparison bars */}
      <div className="space-y-3">
        {/* Baseline */}
        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-text-secondary">
              ① 基准无 Bias 区间：
              <strong className="text-text-primary font-mono">
                [{baseFirst}, {calc.unbiasedLast}]
              </strong>
            </span>
            <span className="font-mono text-accent-emerald">
              共 {calc.baseCount} 层
            </span>
          </div>
          <div className="grid grid-cols-16 gap-1">
            {levels.map((lv) => {
              const active = lv >= baseFirst && lv <= calc.unbiasedLast;
              return (
                <div
                  key={`base-${lv}`}
                  className={`h-7 rounded flex items-center justify-center text-[11px] font-mono border transition-colors ${
                    active
                      ? "bg-accent-emerald/25 border-accent-emerald/60 text-text-primary font-semibold"
                      : "bg-bg-secondary border-border-primary text-text-tertiary/50"
                  }`}
                >
                  {lv}
                </div>
              );
            })}
          </div>
        </div>

        {/* Naive */}
        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-text-secondary">
              ② 不平移 FirstLevel（仅加 LastLevel）：
              <strong className="text-text-primary font-mono">
                [{baseFirst}, {calc.biasedLast}]
              </strong>
            </span>
            <span
              className={`font-mono flex items-center gap-1 ${
                calc.countChangedNaive ? "text-red-400" : "text-accent-emerald"
              }`}
            >
              {calc.countChangedNaive ? (
                <>
                  <XCircle className="w-3.5 h-3.5" />
                  <span>
                    变成 {calc.naiveCount} 层（层数变化 → CacheManager 整组销毁重建！）
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>保持 {calc.naiveCount} 层</span>
                </>
              )}
            </span>
          </div>
          <div className="grid grid-cols-16 gap-1">
            {levels.map((lv) => {
              const active = lv >= baseFirst && lv <= calc.biasedLast;
              const overflow = active && lv > calc.unbiasedLast;
              return (
                <div
                  key={`naive-${lv}`}
                  className={`h-7 rounded flex items-center justify-center text-[11px] font-mono border transition-colors ${
                    overflow
                      ? "bg-red-500/30 border-red-400 text-red-200 font-semibold"
                      : active
                      ? "bg-accent-blue/25 border-accent-blue/50 text-text-primary"
                      : "bg-bg-secondary border-border-primary text-text-tertiary/50"
                  }`}
                >
                  {lv}
                </div>
              );
            })}
          </div>
        </div>

        {/* Stable shift */}
        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-text-secondary">
              ③ KG 稳定层数平移（FirstLevel += Shift）：
              <strong className="text-text-primary font-mono">
                [{calc.shiftedFirst}, {calc.biasedLast}]
              </strong>
            </span>
            <span className="font-mono flex items-center gap-1 text-accent-amber">
              {calc.firstChangedStable ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>
                    保持 {calc.stableCount} 层（避免整组重建；UpdateClipmap 仅触发层区间失效）
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>保持 {calc.stableCount} 层（零失效）</span>
                </>
              )}
            </span>
          </div>
          <div className="grid grid-cols-16 gap-1">
            {levels.map((lv) => {
              const active = lv >= calc.shiftedFirst && lv <= calc.biasedLast;
              const dropped = lv >= baseFirst && lv < calc.shiftedFirst;
              return (
                <div
                  key={`stable-${lv}`}
                  className={`h-7 rounded flex items-center justify-center text-[11px] font-mono border transition-colors ${
                    active
                      ? "bg-accent-amber/25 border-accent-amber/70 text-text-primary font-semibold"
                      : dropped
                      ? "bg-bg-tertiary border-dashed border-accent-amber/40 text-text-tertiary line-through"
                      : "bg-bg-secondary border-border-primary text-text-tertiary/50"
                  }`}
                >
                  {lv}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── 3. Lumen 四层故障链路实时交互排查器 ─── */
export function LumenPipelineInspectorWidget() {
  const [hasGeometry, setHasGeometry] = useState(true);
  const [hasSurfaceCache, setHasSurfaceCache] = useState(true);
  const [hasRcBudget, setHasRcBudget] = useState(true);
  const [hitLighting, setHitLighting] = useState(false);

  const surfaceOk = hasGeometry && (hasSurfaceCache || hitLighting);
  const spgOk = surfaceOk;

  const diagnosis = !hasGeometry
    ? "几何层（SDF / TLAS）缺失：射线无法命中离屏墙体，调高射线数或历史权重均无效。"
    : !hasSurfaceCache && !hitLighting
    ? "表面光照层（Surface Cache）缺页/未驻留且未开 Hit Lighting：射线命中了几何但取回黑色（dummy 纹理）。"
    : !hasSurfaceCache && hitLighting
    ? "Surface Cache 缺页，但当前路径开启了 Hit Lighting：可在支持 Hit Lighting 的硬件路径现场着色补光（成本上升）。"
    : !hasRcBudget
    ? "世界 Radiance Cache 预算紧张：远处光照更新滞后或复用旧探针，但近场屏幕与 Surface Cache 命中仍可工作。"
    : "四层链路全部健康：Screen Probe 标记空间需求 → RC 按预算复用/更新 → 追踪取光 → 像素积分与历史过滤。";

  return (
    <div className="my-4 p-4 rounded-xl border border-accent-blue/35 bg-bg-primary/90 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-accent-blue">
          <Layers className="w-4 h-4" />
          <span>交互式因果模拟器：点击开关观察 Lumen 四层数据流哪里断开</span>
        </div>
        <button
          type="button"
          onClick={() => {
            setHasGeometry(true);
            setHasSurfaceCache(true);
            setHasRcBudget(true);
            setHitLighting(false);
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs bg-bg-tertiary text-text-secondary hover:text-text-primary border border-border-primary cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span>重置</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-2 mb-4 text-xs">
        {[
          { label: "1. 离屏几何表示 (SDF/TLAS)", val: hasGeometry, set: setHasGeometry },
          { label: "2. Surface Cache 页已驻留", val: hasSurfaceCache, set: setHasSurfaceCache },
          { label: "3. 世界 RC 更新预算充足", val: hasRcBudget, set: setHasRcBudget },
          { label: "可选: Hit Lighting 开启", val: hitLighting, set: setHitLighting },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => item.set(!item.val)}
            className={`px-3 py-1.5 rounded-lg border transition-colors cursor-pointer font-medium ${
              item.val
                ? "bg-accent-emerald/15 border-accent-emerald/50 text-accent-emerald"
                : "bg-red-500/15 border-red-400/50 text-red-300"
            }`}
          >
            {item.val ? "✓ " : "✕ "}
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3 text-xs">
        {[
          { name: "① 几何求交", ok: hasGeometry, note: hasGeometry ? "命中交点 H" : "离屏 Miss" },
          {
            name: "② 命中取光",
            ok: surfaceOk,
            note: !hasGeometry
              ? "无交点"
              : hasSurfaceCache
              ? "读取 Surface Cache"
              : hitLighting
              ? "Hit Lighting 现场着色"
              : "缺页 → 黑色 Dummy",
          },
          {
            name: "③ 世界 RC",
            ok: hasRcBudget && surfaceOk,
            note: !surfaceOk ? "上游断光" : hasRcBudget ? "按需更新/复用" : "预算受限(滞后)",
          },
          {
            name: "④ SPG 像素积分",
            ok: spgOk,
            note: spgOk ? "输出间接光" : "画面反弹光缺失",
          },
        ].map((stage) => (
          <div
            key={stage.name}
            className={`p-2.5 rounded-lg border ${
              stage.ok
                ? "bg-accent-emerald/10 border-accent-emerald/40 text-text-primary"
                : "bg-red-500/10 border-red-400/40 text-red-200"
            }`}
          >
            <div className="font-semibold mb-0.5">{stage.name}</div>
            <div className="text-[11px] opacity-85">{stage.note}</div>
          </div>
        ))}
      </div>

      <div className="text-xs px-3 py-2 rounded-lg bg-bg-secondary border border-border-primary text-text-secondary">
        <strong className="text-text-primary">实时诊断结论：</strong>
        {diagnosis}
      </div>
    </div>
  );
}

/* ─── 4. Nanite 流送三态（IO / 驻留 / 可遍历）交互模拟器 ─── */
export function NaniteLodStreamingWidget() {
  const [ioDone, setIoDone] = useState(true);
  const [parentReady, setParentReady] = useState(true);
  const [groupComplete, setGroupComplete] = useState(false);
  const [fixupDone, setFixupDone] = useState(false);

  const canDecode = ioDone && parentReady;
  const canTraverseFine = canDecode && groupComplete && fixupDone;

  return (
    <div className="my-4 p-4 rounded-xl border border-accent-purple/35 bg-bg-primary/90 font-sans">
      <div className="flex items-center gap-2 text-sm font-semibold text-accent-purple mb-3">
        <Layers className="w-4 h-4" />
        <span>交互式推演：为什么“页已经 IO 读完”，画面仍停留在粗细节？</span>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3 text-xs">
        {[
          { step: "1. 磁盘 IO 完成", val: ioDone, set: setIoDone },
          { step: "2. 父页转码依赖就绪", val: parentReady, set: setParentReady },
          { step: "3. LOD 替换组页面齐备", val: groupComplete, set: setGroupComplete },
          { step: "4. Hierarchy Fixup 接通", val: fixupDone, set: setFixupDone },
        ].map((s) => (
          <button
            key={s.step}
            type="button"
            onClick={() => s.set(!s.val)}
            className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
              s.val
                ? "bg-accent-emerald/15 border-accent-emerald/50 text-text-primary"
                : "bg-bg-secondary border-border-primary text-text-tertiary"
            }`}
          >
            <div className="font-semibold">{s.val ? "✓ " : "○ "}{s.step}</div>
          </button>
        ))}
      </div>
      <div
        className={`text-xs px-3 py-2 rounded-lg border ${
          canTraverseFine
            ? "bg-accent-emerald/15 border-accent-emerald/40 text-accent-emerald"
            : "bg-accent-amber/10 border-accent-amber/40 text-accent-amber"
        }`}
      >
        <strong>当前帧可见表示：</strong>
        {canTraverseFine
          ? "细层级 Cluster 已接通可遍历，GPU 剔除本帧可选用精细几何！"
          : !ioDone
          ? "仍处于粗表示（Root/已驻留层）：IO 尚未返回。"
          : !parentReady
          ? "仍处于粗表示：虽然当前页 IO 完成，但父页相对编码依赖未就绪，禁止转码。"
          : !groupComplete
          ? "仍处于粗表示：单页就绪不会提前接通不完整的 LOD 替换组（防止粗细接缝裂纹）。"
          : "仍处于粗表示：页面齐备但 Hierarchy/Leaf Fixup 尚未完成，需等 Fixup 落地后下一帧遍历生效。"}
      </div>
    </div>
  );
}

/* ─── 5. RDG 反向可达 Pass 裁剪交互模拟器 ─── */
export function RdgPassCullingWidget() {
  const [passCExtracted, setPassCExtracted] = useState(true);
  const [passDNeverCull, setPassDNeverCull] = useState(false);
  const [passBLinked, setPassBLinked] = useState(true);

  const keepC = passCExtracted;
  const keepB = keepC && passBLinked;
  const keepA = keepB;
  const keepD = passDNeverCull;

  const nodes = [
    { id: "Pass A", desc: "生产 GBuffer 纹理", keep: keepA, root: false },
    { id: "Pass B", desc: "消费 A → 写 Lighting", keep: keepB, root: false },
    { id: "Pass C", desc: "消费 B → 写 SceneColor", keep: keepC, root: passCExtracted },
    { id: "Pass D", desc: "旁路调试 Pass (无输出)", keep: keepD, root: passDNeverCull },
  ];

  return (
    <div className="my-4 p-4 rounded-xl border border-accent-cyan/35 bg-bg-primary/90 font-sans">
      <div className="flex items-center gap-2 text-sm font-semibold text-accent-cyan mb-3">
        <Sliders className="w-4 h-4" />
        <span>交互式推演：RDG 编译期反向可达裁剪模拟器</span>
      </div>
      <div className="flex flex-wrap gap-2 mb-3 text-xs">
        <button
          type="button"
          onClick={() => setPassCExtracted((v) => !v)}
          className={`px-2.5 py-1 rounded-md border cursor-pointer ${
            passCExtracted
              ? "bg-accent-emerald/15 border-accent-emerald/50 text-accent-emerald"
              : "bg-bg-secondary border-border-primary text-text-tertiary"
          }`}
        >
          {passCExtracted ? "✓ " : "○ "}Pass C 写 External / Extracted 资源（保留根）
        </button>
        <button
          type="button"
          onClick={() => setPassBLinked((v) => !v)}
          className={`px-2.5 py-1 rounded-md border cursor-pointer ${
            passBLinked
              ? "bg-accent-emerald/15 border-accent-emerald/50 text-accent-emerald"
              : "bg-red-500/15 border-red-400/50 text-red-300"
          }`}
        >
          {passBLinked ? "✓ " : "✕ "}Pass C 参数正确声明读取 Pass B 输出
        </button>
        <button
          type="button"
          onClick={() => setPassDNeverCull((v) => !v)}
          className={`px-2.5 py-1 rounded-md border cursor-pointer ${
            passDNeverCull
              ? "bg-accent-amber/15 border-accent-amber/50 text-accent-amber"
              : "bg-bg-secondary border-border-primary text-text-tertiary"
          }`}
        >
          {passDNeverCull ? "✓ " : "○ "}Pass D 标记 NeverCull
        </button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
        {nodes.map((n) => (
          <div
            key={n.id}
            className={`p-2.5 rounded-lg border transition-colors ${
              n.keep
                ? "bg-accent-emerald/15 border-accent-emerald/50 text-text-primary"
                : "bg-bg-secondary border-dashed border-border-secondary text-text-tertiary opacity-65 line-through"
            }`}
          >
            <div className="flex items-center justify-between font-semibold mb-0.5">
              <span>{n.id}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-primary/60 no-underline">
                {n.keep ? (n.root ? "保留根" : "反向保留") : "已裁剪"}
              </span>
            </div>
            <div className="text-[11px]">{n.desc}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── 6. PRT 探针边界锁定与盒状候选偏移交互模拟器（TetrahedronAdjustProbe.usf） ─── */
const extent = { x: 800, y: 400, z: 400 };

export function PrtProbeAdjustWidget() {
  // Volume half-extents (800, 400, 400) matching the non-cubic example in PRT docs
  const [posX, setPosX] = useState(800);
  const [posY, setPosY] = useState(400);
  const [posZ, setPosZ] = useState(400);
  const [probeInterval, setProbeInterval] = useState(100);

  const state = useMemo(() => {
    const marginX = 1 - Math.abs(posX / extent.x);
    const marginY = 1 - Math.abs(posY / extent.y);
    const marginZ = 1 - Math.abs(posZ / extent.z);
    const lockX = marginX < 0.05;
    const lockY = marginY < 0.05;
    const lockZ = marginZ < 0.05;
    const isCorner = lockX && lockY && lockZ;
    const outX = Math.abs(posX) > extent.x;
    const outY = Math.abs(posY) > extent.y;
    const outZ = Math.abs(posZ) > extent.z;
    const anyLockedOut = (lockX && outX) || (lockY && outY) || (lockZ && outZ);

    return {
      marginX,
      marginY,
      marginZ,
      lockX,
      lockY,
      lockZ,
      isCorner,
      outX,
      outY,
      outZ,
      anyLockedOut,
    };
  }, [posX, posY, posZ]);

  return (
    <div className="my-5 p-4 rounded-xl border border-accent-emerald/35 bg-bg-primary/90 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-accent-emerald">
          <Sliders className="w-4 h-4" />
          <span>随包交互推演：PRT 探针边界锁定与盒状候选偏移（Volume 半径 800×400×400）</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => { setPosX(800); setPosY(400); setPosZ(400); }}
            className="px-2 py-0.5 rounded bg-bg-tertiary text-text-secondary hover:text-text-primary border border-border-primary cursor-pointer"
          >
            初始角点 (Corner)
          </button>
          <button
            type="button"
            onClick={() => { setPosX(600); setPosY(520); setPosZ(100); }}
            className="px-2 py-0.5 rounded bg-accent-amber/15 text-accent-amber border border-accent-amber/35 hover:bg-accent-amber/25 cursor-pointer"
          >
            非角点但 Y 在盒外
          </button>
          <button
            type="button"
            onClick={() => { setPosX(200); setPosY(120); setPosZ(80); }}
            className="px-2 py-0.5 rounded bg-bg-tertiary text-text-secondary hover:text-text-primary border border-border-primary cursor-pointer"
          >
            内部自由点
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 mb-4 text-xs">
        {[
          { axis: "X", val: posX, set: setPosX, min: -960, max: 960, ext: extent.x, margin: state.marginX, locked: state.lockX, out: state.outX },
          { axis: "Y", val: posY, set: setPosY, min: -600, max: 600, ext: extent.y, margin: state.marginY, locked: state.lockY, out: state.outY },
          { axis: "Z", val: posZ, set: setPosZ, min: -600, max: 600, ext: extent.z, margin: state.marginZ, locked: state.lockZ, out: state.outZ },
        ].map((a) => (
          <label key={a.axis} className="p-2.5 rounded-lg bg-bg-secondary border border-border-primary">
            <div className="flex justify-between mb-1">
              <span className="font-semibold text-text-primary">
                {a.axis} (半径 ±{a.ext})
              </span>
              <span className={`font-mono ${a.locked ? "text-accent-amber" : "text-accent-emerald"}`}>
                {a.val}
              </span>
            </div>
            <input
              type="range"
              min={a.min}
              max={a.max}
              step={20}
              value={a.val}
              onChange={(e) => a.set(Number(e.target.value))}
              className="w-full accent-[var(--accent-emerald)] cursor-pointer"
            />
            <div className="text-[11px] font-mono mt-1 text-text-tertiary">
              1-|p/E| = {a.margin.toFixed(2)} →{" "}
              <span className={a.locked ? "text-accent-amber font-semibold" : "text-accent-emerald"}>
                {a.locked ? (a.out ? "盒外锁定" : "边界锁定") : "自由可写回"}
              </span>
            </div>
          </label>
        ))}

        <label className="p-2.5 rounded-lg bg-bg-secondary border border-border-primary">
          <div className="flex justify-between mb-1">
            <span className="font-semibold text-text-primary">ProbeInterval</span>
            <span className="font-mono text-text-primary">{probeInterval}</span>
          </div>
          <input
            type="range"
            min={40}
            max={200}
            step={20}
            value={probeInterval}
            onChange={(e) => setProbeInterval(Number(e.target.value))}
            className="w-full accent-[var(--accent-blue)] cursor-pointer"
          />
          <div className="text-[11px] text-text-tertiary mt-1">
            缩放未锁定轴上的盒状候选偏移；每个候选点再做球面射线 TestOutside。
          </div>
        </label>
      </div>

      <div
        className={`text-xs px-3 py-2.5 rounded-lg border ${
          state.isCorner
            ? "bg-accent-blue/10 border-accent-blue/40 text-text-primary"
            : state.anyLockedOut
            ? "bg-accent-amber/15 border-accent-amber/50 text-text-primary"
            : "bg-accent-emerald/10 border-accent-emerald/40 text-text-primary"
        }`}
      >
        <strong>执行分支判定：</strong>
        {state.isCorner
          ? "三分量全部锁定（Corner Probe）→ 完全不迁移，直接跳过 clamp，保留原始角点锚位。"
          : state.anyLockedOut
          ? "非 Corner 分支：虽会对搜索结果做 clamp，但写回时【只写回未锁定分量】——因此已锁定的盒外分量（如 Y > 400）调整后仍留在真实盒外！"
          : "非 Corner 分支：在未锁定分量上按 ProbeInterval 生成盒状候选偏移，每个候选点用随机球面射线做 TestOutside（剔除背面或距离 < 25），优选小位移空位并写回未锁定分量。"}
      </div>
    </div>
  );
}

/* ─── 按页面自动在顶部挂载的核心交互可视化 ─── */
export function PageInteractiveHero({ pagePath }: { pagePath: string }) {
  const p = pagePath.toLowerCase();
  if (p === "vsm/readme.md" || p === "vsm/01-rendering-pipeline.md") {
    return <VsmHtmlSandboxWidget defaultOpen={false} />;
  }
  if (p === "vsm/02-kg-clipmap-and-local-lights.md") {
    return <VsmClipmapLevelWidget />;
  }
  if (p === "prt/03-probes-tetrahedra-and-bricks.md") {
    return <PrtProbeAdjustWidget />;
  }
  if (p === "lumen/architecture-and-frame.md") {
    return <LumenPipelineInspectorWidget />;
  }
  if (p === "nanite/architecture-and-dataflow.md" || p === "nanite/streaming-lifecycle.md") {
    return <NaniteLodStreamingWidget />;
  }
  if (p === "rdg/graph-execution.md") {
    return <RdgPassCullingWidget />;
  }
  return null;
}

/* ─── 按 <details> 标题自动在展开内容中注入对应交互可视化 ─── */
export function DetailsInteractiveCompanion({
  summaryText,
  pagePath,
}: {
  summaryText: string;
  pagePath: string;
}) {
  if (pagePath.toLowerCase().startsWith("vsm/") && summaryText.includes("LastLevel") && summaryText.includes("稳定层数")) {
    return <VsmClipmapLevelWidget />;
  }
  if (
    pagePath.toLowerCase().startsWith("vsm/") &&
    (summaryText.includes("4 个交互模块") || summaryText.includes("虚拟页表"))
  ) {
    return <VsmHtmlSandboxWidget defaultOpen={false} />;
  }
  return null;
}
