import type { Track } from "@shared/types/player";
import { fetchSeedTracks } from "@/apis/recommend/netease";
import { useHistoryStore } from "@/stores/history";
import { useMediaStore } from "@/stores/media";
import { useUserStore } from "@/stores/user";
import * as player from "@/core/player";

/**
 * 仅接受有明确平台播放 ID 的网易云曲目
 * @param track - 当前或历史播放曲目
 */
const isSeedTrack = (track: Track | null): track is Track =>
  track?.source === "netease" && /^[1-9]\d*$/.test(track.id);

/** 首页相似歌曲只读预览，换账号或离开首页丢弃迟到结果 */
export const useSeedRecommend = () => {
  const media = useMediaStore();
  const history = useHistoryStore();
  const user = useUserStore();
  const seed = shallowRef<Pick<Track, "id" | "title"> | null>(null);
  const tracks = shallowRef<Track[]>([]);
  const loading = ref(false);
  const failed = ref(false);
  const noSeed = ref(false);
  let active = false;
  let pending: AbortController | undefined;
  let attempted: typeof seed.value = null;

  /**
   * 自动读取当前曲；只有用户请求换一首时才从本地历史取种子
   * @param mode - 当前曲、重试原种子或切换到本地历史中的下一首
   */
  const load = async (mode: "current" | "retry" | "next"): Promise<void> => {
    if (!active || loading.value) return;
    const current = media.track;
    const currentSeed = isSeedTrack(current) ? current : null;
    if (mode === "current" && !currentSeed) return;
    const request = new AbortController();
    pending = request;
    const userId = user.profile?.userId;
    loading.value = true;
    failed.value = false;
    noSeed.value = false;
    try {
      let choice = mode === "retry" ? (attempted ?? currentSeed) : currentSeed;
      if (mode === "next") {
        await history.load();
        if (request.signal.aborted || userId !== user.profile?.userId) return;
        const candidates: Track[] = currentSeed ? [currentSeed] : [];
        const seen = new Set(candidates.map((item) => item.id));
        for (const { track } of history.entries) {
          if (!isSeedTrack(track) || seen.has(track.id)) continue;
          seen.add(track.id);
          candidates.push(track);
          if (candidates.length >= 12) break;
        }
        if (candidates.length) {
          const previous = candidates.findIndex((item) => item.id === attempted?.id);
          choice = candidates[(previous + 1) % candidates.length];
        }
      }
      if (!choice || (mode === "next" && choice.id === seed.value?.id)) {
        noSeed.value = true;
        return;
      }
      const snapshot = { id: choice.id, title: choice.title };
      attempted = snapshot;
      const next = await fetchSeedTracks(snapshot.id, request.signal);
      if (request.signal.aborted || userId !== user.profile?.userId) return;
      seed.value = snapshot;
      tracks.value = next;
    } catch {
      if (request.signal.aborted || userId !== user.profile?.userId) return;
      failed.value = true;
    } finally {
      if (pending === request) {
        pending = undefined;
        loading.value = false;
      }
    }
  };

  /** 有当前网易云曲目才自动获取，不在每次切歌时刷新已展示的卡片 */
  const activate = (): void => {
    active = true;
    if (!seed.value && !failed.value) void load("current");
  };

  /** 离开时废弃旧响应，保留已经展示的卡片用于返回 */
  const deactivate = (): void => {
    active = false;
    pending?.abort();
    pending = undefined;
    loading.value = false;
  };

  /** 仅当用户点击播放时启动推荐列表的正常播放流程 */
  const play = async (): Promise<void> => {
    if (active && !loading.value && tracks.value.length) {
      await player.playFrom(tracks.value, { startIndex: 0 });
    }
  };

  watch([() => media.track?.source, () => media.track?.id], () => {
    noSeed.value = false;
    if (active && !seed.value && !failed.value) void load("current");
  });
  watch(
    () => user.profile?.userId,
    () => {
      pending?.abort();
      pending = undefined;
      attempted = null;
      seed.value = null;
      tracks.value = [];
      loading.value = false;
      failed.value = false;
      noSeed.value = false;
      if (active) void load("current");
    },
    { flush: "sync" },
  );
  onScopeDispose(deactivate);

  return { seed, tracks, loading, failed, noSeed, activate, deactivate, load, play };
};
