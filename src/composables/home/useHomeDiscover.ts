import type { CoverItem } from "@/types/artist";
import { useUserStore } from "@/stores/user";
import { fetchRecommendPlaylists, fetchRadarPlaylists } from "@/apis/recommend/netease";

const CACHE_TTL = 30 * 60 * 1000;

interface PlaylistSnapshot {
  at: number;
  items: CoverItem[];
}

interface DiscoverCache {
  userId: number | null;
  recommend?: PlaylistSnapshot;
  radar?: PlaylistSnapshot;
}

/** 只保留当前账号的成功结果，不缓存失败或跨账号累积 */
let cache: DiscoverCache | undefined;

/**
 * 判断成功结果是否仍可复用，专属推荐跨本地日期即过期
 * @param snapshot - 上次成功取得的内容
 * @param daily - 是否检查本地日期
 */
const isFresh = (snapshot: PlaylistSnapshot | undefined, daily: boolean): boolean => {
  if (!snapshot) return false;
  const now = Date.now();
  const age = now - snapshot.at;
  return (
    age >= 0 &&
    age < CACHE_TTL &&
    (!daily || new Date(now).toDateString() === new Date(snapshot.at).toDateString())
  );
};

/** 首页激活时按需刷新歌单与雷达，保留同账号的旧卡片直至刷新成功 */
export const useHomeDiscover = () => {
  const { t } = useI18n();
  const user = useUserStore();
  const accountId = computed(() => user.profile?.userId ?? null);
  let active = false;
  let version = 0;
  const recommendPlaylists = shallowRef<CoverItem[]>([]);
  const radarPlaylists = shallowRef<CoverItem[]>([]);
  const recommendLoading = ref(false);
  const recommendFailed = ref(false);
  const radarLoading = ref(false);

  const recommendTitle = computed(() =>
    user.isLoggedIn ? t("home.recommend.title") : t("home.recommend.titleGuest"),
  );
  const recommendSubtitle = computed(() =>
    user.isLoggedIn ? t("home.recommend.subtitle") : t("home.recommend.subtitleGuest"),
  );

  /**
   * 读取一个分区，重复激活和点击在途合并；旧账号结果不能发布或回写缓存
   * @param section - 歌单分区
   * @param force - 跳过首页内存缓存（平台请求仍遵守公共缓存）
   */
  const loadSection = async (section: "recommend" | "radar", force = false): Promise<void> => {
    const userId = accountId.value;
    if (!active || (section === "radar" && userId === null)) return;
    const recommend = section === "recommend";
    const loading = recommend ? recommendLoading : radarLoading;
    if (loading.value) return;
    const items = recommend ? recommendPlaylists : radarPlaylists;
    const current = cache?.userId === userId ? cache[section] : undefined;
    if (current) items.value = current.items;
    if (!force && isFresh(current, recommend)) return;
    if (recommend) recommendFailed.value = false;
    const token = version;
    const at = Date.now();
    loading.value = true;
    try {
      const next = await (recommend
        ? fetchRecommendPlaylists(userId !== null)
        : fetchRadarPlaylists());
      if (token !== version || accountId.value !== userId) return;
      if (cache?.userId !== userId) cache = { userId };
      cache[section] = { at, items: next };
      items.value = next;
    } catch {
      if (token !== version || accountId.value !== userId) return;
      if (recommend) recommendFailed.value = true;
      console.warn(`[home] ${section} playlists failed`);
    } finally {
      if (token === version) loading.value = false;
    }
  };

  /** 首次进入或返回首页时检查缓存，不启动后台轮询 */
  const load = async (): Promise<void> => {
    active = true;
    await Promise.all([loadSection("recommend"), loadSection("radar")]);
  };

  /** 手动重新读取歌单，不连带请求雷达 */
  const refreshRecommend = (): Promise<void> => loadSection("recommend", true);

  /** 离开首页后不启动新的请求，再次激活时重新检查 */
  const deactivate = (): void => {
    active = false;
  };

  watch(
    accountId,
    () => {
      version++;
      cache = undefined;
      recommendPlaylists.value = [];
      radarPlaylists.value = [];
      recommendFailed.value = false;
      recommendLoading.value = false;
      radarLoading.value = false;
      if (active) void load();
    },
    { flush: "sync" },
  );

  onScopeDispose(() => {
    active = false;
    version++;
  });

  return {
    recommendPlaylists,
    recommendTitle,
    recommendSubtitle,
    recommendLoading,
    recommendFailed,
    radarPlaylists,
    load,
    refreshRecommend,
    deactivate,
  };
};
