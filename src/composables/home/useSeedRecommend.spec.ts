import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, shallowReactive, type EffectScope } from "vue";
import { flushPromises } from "@vue/test-utils";
import type { Track } from "@shared/types/player";
import type { HistoryEntry } from "@/stores/history";
import { useSeedRecommend } from "./useSeedRecommend";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  play: vi.fn(),
  loadHistory: vi.fn(),
  media: {} as { track: Track | null },
  history: {} as { entries: HistoryEntry[]; load: () => Promise<void> },
  user: {} as { profile: { userId: number } | null },
}));
vi.mock("@/apis/recommend/netease", () => ({ fetchSeedTracks: mocks.fetch }));
vi.mock("@/core/player", () => ({ playFrom: mocks.play }));
vi.mock("@/stores/media", () => ({ useMediaStore: () => mocks.media }));
vi.mock("@/stores/history", () => ({ useHistoryStore: () => mocks.history }));
vi.mock("@/stores/user", () => ({ useUserStore: () => mocks.user }));

const current: Track = {
  id: "10",
  cloudId: "1000",
  source: "netease",
  duration: 1000,
  artists: [],
  title: "种子歌曲",
};
const recent = { ...current, id: "20", title: "历史歌曲" };
const result = { ...current, id: "30", title: "相似歌曲" };
let scope: EffectScope;

/** 创建由测试控制结束顺序的请求 */
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.fetch.mockResolvedValue([result]);
  mocks.loadHistory.mockResolvedValue(undefined);
  mocks.media = shallowReactive({ track: current });
  mocks.user = shallowReactive({ profile: { userId: 1 } });
  mocks.history = { entries: [{ track: recent, playedAt: 1 }], load: mocks.loadHistory };
  scope = effectScope();
});
afterEach(() => scope.stop());

describe("首页按歌推荐", () => {
  it("只把当前网易云播放 ID 用作种子，不读历史、不自动改播放", async () => {
    const state = scope.run(useSeedRecommend)!;
    state.activate();
    await flushPromises();
    expect(mocks.fetch).toHaveBeenCalledExactlyOnceWith("10", expect.any(AbortSignal));
    expect(mocks.loadHistory).not.toHaveBeenCalled();
    expect(state.seed.value).toEqual({ id: "10", title: "种子歌曲" });
    expect(mocks.play).not.toHaveBeenCalled();
    await state.play();
    expect(mocks.play).toHaveBeenCalledExactlyOnceWith([result], { startIndex: 0 });
  });

  it.each(["local", "qqmusic", "kugou", "streaming", "plugin"] as const)(
    "%s 曲目不会触发网易云自动查询",
    async (source) => {
      mocks.media.track = { ...current, source };
      const state = scope.run(useSeedRecommend)!;
      state.activate();
      await flushPromises();
      expect(mocks.fetch).not.toHaveBeenCalled();
      expect(mocks.loadHistory).not.toHaveBeenCalled();
    },
  );

  it("换首歌仅在点击时读取历史，只发送有效且去重的一首网易云歌曲 ID", async () => {
    mocks.history.entries = [
      { track: current, playedAt: 4 },
      { track: { ...recent, source: "local" }, playedAt: 3 },
      { track: { ...recent, id: "0" }, playedAt: 2 },
      { track: recent, playedAt: 1 },
    ];
    const state = scope.run(useSeedRecommend)!;
    state.activate();
    await flushPromises();
    await state.load("next");
    expect(mocks.loadHistory).toHaveBeenCalledTimes(1);
    expect(mocks.fetch.mock.calls.map(([id]) => id)).toEqual(["10", "20"]);
    expect(state.seed.value?.id).toBe("20");
    expect(mocks.play).not.toHaveBeenCalled();
  });

  it("没有有效种子时显示提示，不发平台请求", async () => {
    mocks.media.track = { ...current, id: "0" };
    mocks.history.entries = [];
    const state = scope.run(useSeedRecommend)!;
    state.activate();
    expect(mocks.fetch).not.toHaveBeenCalled();
    await state.load("next");
    expect(state.noSeed.value).toBe(true);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("只有同一首种子时不重复请求，保留已经展示的推荐", async () => {
    mocks.history.entries = [{ track: current, playedAt: 1 }];
    const state = scope.run(useSeedRecommend)!;
    state.activate();
    await flushPromises();
    await state.load("next");
    expect(state.noSeed.value).toBe(true);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(state.tracks.value).toEqual([result]);
  });

  it("加载失败保留已展示的列表，重试失败的种子而不是旧种子", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const state = scope.run(useSeedRecommend)!;
    state.activate();
    await flushPromises();
    mocks.fetch.mockRejectedValueOnce(new Error("offline"));
    await state.load("next");
    expect(state.failed.value).toBe(true);
    expect(state.seed.value?.id).toBe("10");
    expect(state.tracks.value).toEqual([result]);
    await state.load("retry");
    expect(mocks.fetch.mock.calls.map(([id]) => id)).toEqual(["10", "20", "20"]);
    expect(state.seed.value?.id).toBe("20");
  });

  it("切换账号丢弃迟到响应，不终止新账号的加载状态", async () => {
    const old = deferred<Track[]>();
    const next = deferred<Track[]>();
    mocks.fetch.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
    const state = scope.run(useSeedRecommend)!;
    state.activate();
    mocks.user.profile = { userId: 2 };
    expect(mocks.fetch.mock.calls[0][1].aborted).toBe(true);
    old.resolve([{ ...result, id: "40" }]);
    await flushPromises();
    expect(state.tracks.value).toEqual([]);
    expect(state.loading.value).toBe(true);
    next.resolve([result]);
    await flushPromises();
    expect(state.tracks.value).toEqual([result]);
  });

  it("离开时不接受在途结果，卸载后也不继续启动下一阶段的历史查询", async () => {
    const old = deferred<Track[]>();
    mocks.fetch.mockReturnValueOnce(old.promise);
    const state = scope.run(useSeedRecommend)!;
    state.activate();
    state.deactivate();
    old.resolve([result]);
    await flushPromises();
    expect(state.tracks.value).toEqual([]);
    mocks.media.track = null;
    state.activate();
    const history = deferred<void>();
    mocks.loadHistory.mockReturnValueOnce(history.promise);
    const request = state.load("next");
    scope.stop();
    history.resolve(undefined);
    await request;
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
});
