import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import type { ArtistProfile, CoverItem } from "@/types/artist";
import en from "@/i18n/locales/en-US.json";
import zh from "@/i18n/locales/zh-CN.json";
import ArtistPage from "./Artist.vue";

const mocks = vi.hoisted(() => ({ loadArtist: vi.fn() }));
vi.mock("vue-router", () => ({
  useRoute: () => ({
    params: { source: "netease", id: "1" },
    query: { tab: "albums" },
    fullPath: "/artist/netease/1",
  }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/stores/settings", () => ({
  useSettingsStore: () => ({ appearance: { routeTransition: "none" } }),
}));
vi.mock("@/stores/user", () => ({
  useUserStore: () => ({ artists: [], toggleArtistSubscribe: vi.fn() }),
}));
vi.mock("@/services/artistLoader", () => ({ loadArtist: mocks.loadArtist }));
vi.mock("@/services/coverTransition", () => ({
  coverTransitionActive: false,
  getCoverPreview: () => null,
}));
vi.mock("@/core/player", () => ({ playFrom: vi.fn() }));
vi.mock("@/composables/useToast", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/utils/navigate", () => ({ navigateToAlbum: vi.fn() }));
vi.mock("@/apis/artist/netease", () => ({ fetchArtistSongs: vi.fn() }));
vi.mock("@/apis/artist/qqmusic", () => ({ fetchQQMusicArtistSongs: vi.fn() }));

const album = (id: string, year?: number, trackCount?: number): CoverItem => ({
  id,
  title: `专辑 ${id}`,
  trackCount: trackCount ?? 0,
  ...(year ? { year } : {}),
});
const track = { id: "t", source: "netease" as const, title: "歌曲", artists: [], duration: 1000 };
let wrapper: VueWrapper;

/** 挂载歌手页，用显示标题与副标题的封面列表桩校验卡片文案 */
const start = (profile: ArtistProfile, locale = "zh-CN"): void => {
  mocks.loadArtist.mockImplementation(async (_source, _id, options) => {
    options.onUpdate(profile);
  });
  wrapper = mount(ArtistPage, {
    global: {
      plugins: [
        createI18n({
          legacy: false,
          locale,
          messages: { "zh-CN": zh, "en-US": en },
        }),
      ],
      config: { warnHandler: () => {} },
      stubs: {
        CoverList: {
          props: ["items"],
          template:
            '<div><div v-for="item in items" :key="item.id" data-album>{{ item.title }}|{{ item.subtitle }}</div></div>',
        },
        SongList: true,
        SButton: { template: "<button><slot /></button>" },
        SDropdownMenu: true,
        SInput: true,
        SLoading: true,
        STabs: true,
        DetailCover: true,
      },
    },
  });
};

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => wrapper?.unmount());

describe("歌手页专辑卡片", () => {
  it("副标题显示发行年份与曲目数，中文不带「共」", async () => {
    start({
      id: "1",
      name: "歌手",
      source: "netease",
      trackCount: 1,
      albumCount: 3,
      tracks: [track],
      albums: [album("a", 2024, 12), album("b", undefined, 8), album("c", 1999, undefined)],
    });
    await flushPromises();
    expect(wrapper.findAll("[data-album]").map((row) => row.text())).toEqual([
      "专辑 a|2024 · 12 首",
      "专辑 b|8 首",
      "专辑 c|1999",
    ]);
  });

  it("年份或曲目数缺失时不留下悬空分隔符", async () => {
    start({
      id: "1",
      name: "歌手",
      source: "netease",
      trackCount: 1,
      albumCount: 1,
      tracks: [track],
      albums: [album("d", undefined, undefined)],
    });
    await flushPromises();
    const text = wrapper.get("[data-album]").text();
    expect(text).toBe("专辑 d|");
    expect(text).not.toContain("·");
  });

  it("英文界面按单复数显示", async () => {
    start(
      {
        id: "1",
        name: "歌手",
        source: "netease",
        trackCount: 1,
        albumCount: 2,
        tracks: [track],
        albums: [album("a", 2024, 1), album("b", 2024, 12)],
      },
      "en-US",
    );
    await flushPromises();
    expect(wrapper.findAll("[data-album]").map((row) => row.text())).toEqual([
      "专辑 a|2024 · 1 song",
      "专辑 b|2024 · 12 songs",
    ]);
  });
});
