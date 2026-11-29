<script setup lang="ts">
defineOptions({ name: "Home" });

import type { Track } from "@shared/types/player";
import type { CoverItem } from "@/types/artist";
import { useHomeHeader } from "@/composables/home/useHomeHeader";
import { useDailyRecommend } from "@/composables/home/useDailyRecommend";
import { useContinueListening } from "@/composables/home/useContinueListening";
import { useQuickActions } from "@/composables/home/useQuickActions";
import { useHomeDiscover } from "@/composables/home/useHomeDiscover";
import { useSeedRecommend } from "@/composables/home/useSeedRecommend";
import { useFloatingPlayerBar } from "@/composables/useFloatingPlayerBar";
import { navigateToPlaylist } from "@/utils/navigate";
import * as player from "@/core/player";

const { t } = useI18n();
const { isFloatingBar } = useFloatingPlayerBar();

/** 头部 */
const { greetingTitle, greetingSub, headerStats, load: loadHeader } = useHomeHeader();
/** 重点推荐 */
const {
  hero,
  loading: heroLoading,
  previewTracks: heroPreview,
  playAll: playHero,
  addToQueue: addHeroToQueue,
  load: loadHero,
} = useDailyRecommend();
/** 快捷入口 */
const { quickActions } = useQuickActions();
/** 继续聆听 / 反复聆听 */
const {
  items: continueItems,
  title: continueTitle,
  subtitle: continueSubtitle,
  load: loadContinue,
} = useContinueListening();

/** 推荐内容：推荐歌单 / 雷达 */
const {
  recommendPlaylists,
  recommendTitle,
  recommendSubtitle,
  recommendLoading,
  recommendFailed,
  radarPlaylists,
  load: loadDiscover,
  refreshRecommend,
  deactivate: deactivateDiscover,
} = useHomeDiscover();
const seedRecommend = useSeedRecommend();
const {
  seed,
  tracks: seedTracks,
  loading: seedLoading,
  failed: seedFailed,
  noSeed,
} = seedRecommend;

const seedStatus = computed(() => {
  if (seedLoading.value) return "common.loading";
  if (seedFailed.value) return "home.seed.failed";
  if (noSeed.value) return seed.value ? "home.seed.noOtherSeed" : "home.seed.noSeed";
  if (!seed.value) return "home.seed.hint";
  return seedTracks.value.length ? "" : "home.seed.empty";
});

onMounted(() => {
  void loadHeader();
  void loadHero();
  void loadContinue();
});

onActivated(() => {
  void loadDiscover();
  seedRecommend.activate();
});
onDeactivated(() => {
  deactivateDiscover();
  seedRecommend.deactivate();
});

/** 拼接歌手名 */
const artistName = (track: Track): string => track.artists.map((artist) => artist.name).join(" / ");

/** 序号补零为两位 */
const trackNo = (index: number): string => String(index + 1).padStart(2, "0");

/** 打开歌单详情 */
const openPlaylist = (item: CoverItem): void => {
  navigateToPlaylist(item.id, { source: "netease", name: item.title });
};
</script>

<template>
  <!-- 首页滚动由 MainLayout 的 main 统一保存和恢复 -->
  <div class="min-h-full">
    <div
      class="mx-auto flex max-w-[1400px] flex-col gap-6 px-6 pt-6"
      :class="isFloatingBar ? 'pb-28' : 'pb-10'"
    >
      <!-- 问候 -->
      <header class="flex items-start justify-between gap-6">
        <div class="min-w-0">
          <h1 class="text-3xl font-bold text-on-surface text-balance">{{ greetingTitle }}</h1>
          <p class="mt-2 text-sm text-on-surface-variant/70">{{ greetingSub }}</p>
        </div>
        <div class="shrink-0 flex items-center gap-6">
          <div v-for="stat in headerStats" :key="stat.label" class="text-right">
            <div class="flex items-baseline justify-end gap-0.5">
              <span class="text-2xl font-bold text-on-surface tabular-nums">{{ stat.value }}</span>
              <span class="text-sm text-on-surface-variant">{{ stat.unit }}</span>
            </div>
            <div class="mt-0.5 text-xs text-on-surface-variant/50">{{ stat.label }}</div>
          </div>
        </div>
      </header>
      <!-- Hero -->
      <SCard v-if="heroLoading || hero" radius="xl" flush class="min-h-40 -mb-3">
        <div class="flex items-stretch gap-4 p-4">
          <!-- 封面 -->
          <div class="size-32 shrink-0 self-center overflow-hidden rounded-lg">
            <SImg :src="hero?.cover" :alt="hero?.title" class="size-full" />
          </div>
          <!-- 信息 -->
          <div class="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
            <STag v-if="hero" type="default" round size="small" class="self-start">
              {{ hero.tag }}
            </STag>
            <h2 class="truncate text-xl font-bold text-on-surface">{{ hero?.title }}</h2>
            <p class="truncate text-sm text-on-surface-variant/70">{{ hero?.subtitle }}</p>
            <div class="mt-0.5 flex flex-wrap items-center gap-2">
              <SButton
                type="primary"
                round
                size="small"
                class="shrink-0 whitespace-nowrap"
                :disabled="heroLoading"
                @click="playHero"
              >
                <template #icon><IconLucidePlay /></template>
                {{ t("home.hero.play") }}
              </SButton>
              <SButton
                variant="secondary"
                round
                size="small"
                class="shrink-0 whitespace-nowrap"
                :disabled="heroLoading"
                @click="addHeroToQueue"
              >
                <template #icon><IconLucidePlus /></template>
                {{ t("home.hero.addQueue") }}
              </SButton>
            </div>
          </div>
          <!-- 队列预览 -->
          <ul
            v-if="heroPreview.length > 0"
            class="hidden w-80 shrink-0 flex-col border-l border-on-surface/8 pl-4 sidebar:flex"
          >
            <li
              v-for="(track, index) in heroPreview"
              :key="`${track.source}:${track.id}`"
              class="flex flex-1 items-center gap-2.5"
            >
              <span class="w-5 shrink-0 text-xs tabular-nums text-on-surface-variant/35">
                {{ trackNo(index) }}
              </span>
              <span class="flex-1 truncate text-sm text-on-surface">{{ track.title }}</span>
              <span class="max-w-24 shrink-0 truncate text-xs text-on-surface-variant/45">
                {{ artistName(track) }}
              </span>
            </li>
          </ul>
        </div>
      </SCard>
      <!-- 快捷入口 -->
      <section class="grid grid-cols-4 gap-3">
        <SCard
          v-for="action in quickActions"
          :key="action.title"
          radius="xl"
          hoverable
          class="flex items-center gap-3"
          @click="action.run()"
        >
          <div
            class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
          >
            <component :is="action.icon" class="size-5" />
          </div>
          <div class="min-w-0">
            <div class="truncate text-sm font-medium text-on-surface">{{ action.title }}</div>
            <div class="truncate text-xs text-on-surface-variant/50">{{ action.desc }}</div>
          </div>
        </SCard>
      </section>
      <!-- 继续聆听 / 反复聆听 -->
      <section class="flex flex-col gap-3">
        <div>
          <h3 class="text-lg font-semibold text-on-surface">{{ continueTitle }}</h3>
          <p v-if="continueSubtitle" class="mt-0.5 text-xs text-on-surface-variant/50">
            {{ continueSubtitle }}
          </p>
        </div>
        <div v-if="continueItems.length > 0" class="grid grid-cols-3 gap-3">
          <SCard
            v-for="(item, index) in continueItems"
            :key="`${item.track.source}:${item.track.id}`"
            radius="xl"
            size="small"
            hoverable
            class="group flex items-center gap-3"
            @click="player.playNow(item.track)"
          >
            <span
              class="w-5 shrink-0 text-center text-sm font-semibold tabular-nums text-on-surface-variant/30"
            >
              {{ trackNo(index) }}
            </span>
            <div class="relative size-12 shrink-0">
              <SImg :src="item.track.cover" :alt="item.track.title" class="size-12 rounded-lg" />
              <div
                class="absolute inset-0 flex items-center justify-center rounded-lg bg-black/45 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
              >
                <IconLucidePlay class="size-5 text-white" />
              </div>
            </div>
            <div class="min-w-0 flex-1">
              <div class="truncate text-sm text-on-surface">{{ item.track.title }}</div>
              <div class="truncate text-xs text-on-surface-variant/50">
                {{ artistName(item.track) }}
              </div>
            </div>
            <span class="shrink-0 text-xs tabular-nums text-on-surface-variant/45 lt-xl:hidden">
              {{ t("home.continue.playCount", { count: item.playCount }, item.playCount) }}
            </span>
          </SCard>
        </div>
        <div
          v-else
          class="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-on-surface/12 py-10 text-on-surface-variant/40"
        >
          <IconLucideHeadphones class="size-7" />
          <span class="text-sm">{{ t("home.continue.empty") }}</span>
        </div>
      </section>
      <!-- 推荐歌单 / 专属歌单 -->
      <section class="flex flex-col gap-3">
        <div class="flex items-center justify-between gap-3">
          <div>
            <h3 class="text-lg font-semibold text-on-surface">{{ recommendTitle }}</h3>
            <p class="mt-0.5 text-xs text-on-surface-variant/50">{{ recommendSubtitle }}</p>
          </div>
          <SButton
            variant="secondary"
            size="small"
            :loading="recommendLoading"
            @click="refreshRecommend"
          >
            <template #icon><IconLucideRefreshCw /></template>
            {{ t("home.recommend.refresh") }}
          </SButton>
        </div>
        <p v-if="recommendFailed" class="text-sm text-on-surface-variant" role="status">
          {{ t("home.recommend.failed") }}
        </p>
        <CoverList
          v-if="recommendPlaylists.length"
          :items="recommendPlaylists"
          :virtual="false"
          :gap="16"
          @click="openPlaylist"
        />
        <p v-else-if="!recommendFailed" class="py-3 text-sm text-on-surface-variant" role="status">
          {{ t(recommendLoading ? "common.loading" : "home.recommend.empty") }}
        </p>
      </section>
      <!-- 雷达歌单 -->
      <section v-if="radarPlaylists.length > 0" class="flex flex-col gap-3">
        <div>
          <h3 class="text-lg font-semibold text-on-surface">{{ t("home.radar.title") }}</h3>
          <p class="mt-0.5 text-xs text-on-surface-variant/50">{{ t("home.radar.subtitle") }}</p>
        </div>
        <CoverList :items="radarPlaylists" :virtual="false" :gap="16" @click="openPlaylist" />
      </section>
      <!-- 放在歌单后方，按需加载时不推移已有歌单 -->
      <section class="flex flex-col gap-3">
        <div class="flex flex-wrap items-center gap-3">
          <h3 class="min-w-0 break-words text-lg font-semibold text-on-surface">
            {{ seed ? t("home.seed.title", { song: seed.title }) : t("home.seed.heading") }}
          </h3>
          <SButton
            v-if="seedTracks.length"
            variant="secondary"
            size="small"
            :disabled="seedLoading"
            @click="seedRecommend.play"
          >
            <template #icon><IconLucidePlay /></template>
            {{ t("home.seed.play") }}
          </SButton>
          <div class="ml-auto flex flex-wrap gap-2">
            <SButton
              v-if="seedFailed"
              variant="text"
              size="small"
              @click="seedRecommend.load('retry')"
            >
              {{ t("common.retry") }}
            </SButton>
            <SButton
              variant="secondary"
              size="small"
              :loading="seedLoading"
              @click="seedRecommend.load('next')"
            >
              <template #icon><IconLucideRefreshCw /></template>
              {{ t(seed ? "home.seed.next" : "home.seed.discover") }}
            </SButton>
          </div>
        </div>
        <p v-if="seedStatus" class="text-sm text-on-surface-variant" role="status">
          {{ t(seedStatus) }}
        </p>
        <ul v-if="seedTracks.length" class="grid grid-cols-1 gap-2 md:grid-cols-2">
          <li v-for="track in seedTracks" :key="track.id" class="min-w-0">
            <SButton
              block
              variant="ghost"
              size="auto"
              class="gap-3 p-2 text-left"
              :disabled="seedLoading"
              @click="player.playNow(track)"
            >
              <SImg :src="track.cover" alt="" class="size-11 shrink-0 rounded-lg" />
              <span class="min-w-0">
                <span class="block truncate text-sm font-medium">{{ track.title }}</span>
                <span class="block truncate text-xs text-on-surface-variant">
                  {{ artistName(track) }}
                </span>
              </span>
            </SButton>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
