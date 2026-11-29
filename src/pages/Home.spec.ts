import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { h, ref, shallowRef } from "vue";
import MainLayout from "@/layouts/MainLayout.vue";
import Home from "./Home.vue";

const mocks = vi.hoisted(() => ({
  loadDiscover: vi.fn(),
  deactivateDiscover: vi.fn(),
  refresh: vi.fn(),
  seedActivate: vi.fn(),
  seedDeactivate: vi.fn(),
  seedLoad: vi.fn(),
  open: vi.fn(),
}));
vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("pinia", () => ({ storeToRefs: (store: unknown) => store }));
vi.mock("@/stores/status", () => ({ useStatusStore: () => ({ isPlayerExpanded: ref(false) }) }));
vi.mock("@/stores/media", () => ({ useMediaStore: () => ({ track: null }) }));
vi.mock("@/stores/settings", () => ({
  useSettingsStore: () => ({
    appearance: { layoutMode: "default", routeTransition: "none", seamlessTransition: false },
    reducedMotion: true,
  }),
}));
vi.mock("@/composables/useResponsiveLayout", () => ({
  useResponsiveLayout: () => ({ sidebarCollapsed: ref(false) }),
}));
vi.mock("@/composables/useOrpheusProtocol", () => ({ useOrpheusProtocol: vi.fn() }));
vi.mock("@/composables/useExternalFileHandler", () => ({ useExternalFileHandler: vi.fn() }));
vi.mock("@/composables/useFloatingPlayerBar", () => ({
  useFloatingPlayerBar: () => ({ isFloatingBar: ref(false) }),
}));
vi.mock("@/services/playerTransition", () => ({
  fullPlayerReady: ref(false),
  playerTransitionActive: ref(false),
  cancelPlayerTransition: vi.fn(),
}));
vi.mock("@/services/coverTransition", () => ({
  coverTransitionActive: shallowRef(false),
  installCoverTransitions: vi.fn(),
}));
vi.mock("@/composables/home/useHomeHeader", () => ({
  useHomeHeader: () => ({ headerStats: [], load: vi.fn() }),
}));
vi.mock("@/composables/home/useDailyRecommend", () => ({
  useDailyRecommend: () => ({ hero: null, loading: false, previewTracks: [], load: vi.fn() }),
}));
vi.mock("@/composables/home/useQuickActions", () => ({
  useQuickActions: () => ({ quickActions: [] }),
}));
vi.mock("@/composables/home/useContinueListening", () => ({
  useContinueListening: () => ({ items: [], title: "继续聆听", load: vi.fn() }),
}));
vi.mock("@/composables/home/useHomeDiscover", () => ({
  useHomeDiscover: () => ({
    recommendTitle: "专属歌单",
    recommendSubtitle: "推荐",
    recommendPlaylists: [{ id: "10", title: "专属" }],
    radarPlaylists: [{ id: "20", title: "雷达" }],
    recommendLoading: false,
    recommendFailed: false,
    load: mocks.loadDiscover,
    refreshRecommend: mocks.refresh,
    deactivate: mocks.deactivateDiscover,
  }),
}));
vi.mock("@/composables/home/useSeedRecommend", () => ({
  useSeedRecommend: () => ({
    seed: shallowRef(null),
    tracks: shallowRef([]),
    loading: ref(false),
    failed: ref(false),
    noSeed: ref(false),
    activate: mocks.seedActivate,
    deactivate: mocks.seedDeactivate,
    load: mocks.seedLoad,
  }),
}));
vi.mock("@/core/player", () => ({ playNow: vi.fn() }));
vi.mock("@/utils/navigate", () => ({ navigateToPlaylist: mocks.open }));

let wrapper: VueWrapper | undefined;
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  vi.unstubAllGlobals();
});

describe("首页返回的外层滚动记忆", () => {
  it.each(["专属", "雷达"])("从%s歌单进入详情，返回恢复原滚动位置并重查推荐缓存", async (title) => {
    vi.stubGlobal("api", { window: { setPlayerExpanded: vi.fn() } });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: "/",
          component: MainLayout,
          children: [
            { path: "", name: "home", component: Home },
            {
              path: "collection/:id",
              name: "collection",
              component: { render: () => h("div", { "data-testid": "detail" }) },
            },
          ],
        },
      ],
    });
    mocks.open.mockImplementation((id: string) => router.push(`/collection/${id}`));
    await router.push("/");
    wrapper = mount(
      { render: () => h(RouterView) },
      {
        global: {
          plugins: [router],
          stubs: {
            Transition: false,
            SideBar: true,
            NavHeader: true,
            SToast: true,
            SDialogProvider: true,
            SettingsDialog: true,
            UpdateDialog: true,
            AudioInfoDialog: true,
            SButton: { template: "<button><slot/></button>" },
            SCard: { template: "<section><slot/></section>" },
            IconLucideRefreshCw: true,
            IconLucideHeadphones: true,
            CoverList: {
              props: ["items"],
              emits: ["click"],
              template:
                '<button v-for="item in items" :key="item.id" @click="$emit(\'click\', item)">{{ item.title }}</button>',
            },
          },
        },
      },
    );
    const main = wrapper.get("main").element as HTMLElement;
    expect(main.classList.contains("overflow-y-auto")).toBe(true);
    expect(wrapper.get("main > div:first-child").classes()).not.toContain("overflow-y-auto");
    expect(mocks.loadDiscover).toHaveBeenCalledOnce();
    expect(mocks.seedActivate).toHaveBeenCalledOnce();
    expect(mocks.seedLoad).not.toHaveBeenCalled();
    main.scrollTop = 410;
    await wrapper
      .findAll("button")
      .find((button) => button.text() === title)!
      .trigger("click");
    await vi.waitFor(() => expect(wrapper!.find('[data-testid="detail"]').exists()).toBe(true));
    await vi.waitFor(() => expect(main.scrollTop).toBe(0));
    expect(mocks.deactivateDiscover).toHaveBeenCalledOnce();
    main.scrollTop = 20;
    router.back();
    await flushPromises();
    await vi.waitFor(() => expect(main.scrollTop).toBe(410));
    expect(mocks.loadDiscover).toHaveBeenCalledTimes(2);
    expect(mocks.seedActivate).toHaveBeenCalledTimes(2);
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "home.recommend.refresh")!
      .trigger("click");
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });
});
