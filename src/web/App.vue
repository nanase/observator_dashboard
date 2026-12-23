<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useNow } from './composables/useNow';
import { useObservations } from './composables/useObservations';
import { useTheme } from './composables/useTheme';
import { formatAgo, formatDateLong, formatTime } from './lib/format';
import { icons } from './lib/icons';
import { STALE_SECONDS } from './lib/status';

const route = useRoute();
const now = useNow();
const { latest, shownDevices, fetchedAt, error, sessionExpired } = useObservations();
const theme = useTheme();

const THEME_LABELS = { system: 'デバイスの設定', light: 'ライト', dark: 'ダーク' } as const;
const THEME_ICONS = { system: 'contrast', light: 'light-mode', dark: 'dark-mode' } as const;

const receiving = computed(() => shownDevices.value.filter((d) => now.value - d.lastSeenAt <= STALE_SECONDS).length);

const bare = computed(() => route.meta.bare === true);
const pendingCount = computed(() => latest.value?.pendingCount ?? 0);

function relogin() {
  location.reload();
}
</script>

<template>
  <header v-if="!bare" class="bar">
    <div class="inner">
      <RouterLink to="/" class="brand">
        <span class="logo" aria-hidden="true"><component :is="icons.sensors" /></span>
        <h1>Observator</h1>
      </RouterLink>
      <nav class="tabs" aria-label="画面">
        <RouterLink to="/" :aria-current="route.path === '/' ? 'page' : undefined">
          <component :is="icons.dashboard" />ダッシュボード
        </RouterLink>
        <RouterLink to="/charts" :aria-current="route.path === '/charts' ? 'page' : undefined">
          <component :is="icons['show-chart']" />グラフ
        </RouterLink>
        <RouterLink to="/devices" :aria-current="route.path === '/devices' ? 'page' : undefined">
          <component :is="icons.devices" />デバイス
        </RouterLink>
        <RouterLink to="/mini"><component :is="icons.smartphone" />ミニマル</RouterLink>
      </nav>
      <div class="clock">
        <span class="time">{{ formatTime(now) }}</span>
        <span class="date">{{ formatDateLong(now) }}</span>
      </div>
      <div class="state">
        <span v-if="fetchedAt" title="最終更新"><component :is="icons.update" />{{ formatAgo(now - fetchedAt) }}</span>
        <span v-if="shownDevices.length" title="受信中のデバイス">
          <component :is="icons.sensors" :class="receiving < shownDevices.length ? 'some' : 'all'" />受信
          {{ receiving }} / {{ shownDevices.length }} 台
        </span>
      </div>
      <div class="actions">
        <button
          type="button"
          class="icon-btn"
          :aria-label="`テーマ: ${THEME_LABELS[theme.mode.value]}（押すと切り替え）`"
          :title="`テーマ: ${THEME_LABELS[theme.mode.value]}`"
          @click="theme.cycle"
        >
          <component :is="icons[THEME_ICONS[theme.mode.value]]" />
        </button>
        <RouterLink
          to="/devices"
          class="icon-btn"
          :aria-label="pendingCount ? `承認待ちのデバイス ${pendingCount} 台` : 'デバイスの管理'"
          :title="pendingCount ? `承認待ち ${pendingCount} 台` : '承認待ちはありません'"
        >
          <component :is="icons['how-to-reg']" />
          <span v-if="pendingCount" class="badge">{{ pendingCount }}</span>
        </RouterLink>
      </div>
    </div>
  </header>

  <div v-if="sessionExpired" class="session" role="alert">
    <component :is="icons.warning" />
    ログインの有効期限が切れました。
    <button type="button" class="btn filled" @click="relogin">ログインし直す</button>
  </div>

  <RouterView v-if="bare" />
  <main v-else class="content">
    <p v-if="error" class="error-message">最新の値を取得できませんでした（{{ error }}）。30 秒後に再試行します。</p>
    <RouterView />
  </main>
</template>

<style scoped>
.bar {
  background: var(--bar);
  color: var(--bar-fg);
  border-bottom: 1px solid var(--bar-line);
}
.inner {
  display: flex;
  align-items: center;
  gap: 20px;
  max-width: 1240px;
  margin: 0 auto;
  padding: 10px 24px;
}
.bar :focus-visible {
  outline-color: var(--bar-fg);
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  color: inherit;
  text-decoration: none;
}
.logo {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  background: var(--bar-logo);
  color: #10324c;
  font-size: 24px;
}
.brand h1 {
  font-size: 20px;
}
.tabs {
  display: flex;
  gap: 4px;
}
.tabs a {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 13px;
  border-radius: 10px;
  color: var(--bar-sub);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}
.tabs a:hover,
.bar .icon-btn:hover {
  background: rgba(255, 255, 255, 0.1);
}
.tabs svg {
  font-size: 22px;
}
.tabs a[aria-current='page'] {
  background: var(--tab-current);
  color: var(--tab-current-fg);
}
.clock {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-left: auto;
  white-space: nowrap;
}
.time {
  font-size: 24px;
  font-weight: 600;
}
.date,
.state,
.bar .icon-btn {
  color: var(--bar-sub);
}
.state {
  display: grid;
  font-size: 13px;
}
.state span {
  display: flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.state svg {
  font-size: 18px;
}
.state .some {
  color: #fab219;
}
.state .all {
  color: #5fd35f;
}
.actions {
  display: flex;
}
.badge {
  position: absolute;
  top: 3px;
  right: 3px;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 9px;
  background: #d03b3b;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  line-height: 17px;
  text-align: center;
}
.content {
  max-width: 1240px;
  margin: 0 auto;
  padding: 16px 24px 24px;
}
.content > .error-message {
  margin-bottom: 16px;
}
.session {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 12px;
  padding: 10px 16px;
  background: var(--error-container);
  color: var(--on-error-container);
}
.session svg {
  font-size: 20px;
}

@media (max-width: 1099px) {
  .bar {
    border-bottom: 0;
  }
  .inner {
    flex-wrap: wrap;
    gap: 2px 10px;
    padding: 8px 12px 0;
  }
  .logo {
    width: 32px;
    height: 32px;
    border-radius: 9px;
    font-size: 20px;
  }
  .brand h1 {
    font-size: 17px;
  }
  .clock {
    gap: 6px;
  }
  .time {
    font-size: 20px;
  }
  .date {
    font-size: 12px;
  }
  .state {
    order: 1;
    display: flex;
    gap: 16px;
    width: 100%;
    padding-bottom: 4px;
  }
  .tabs {
    order: 2;
    width: 100%;
    gap: 0;
  }
  .tabs a {
    flex: 1;
    flex-direction: column;
    gap: 0;
    padding: 6px 0;
    border-radius: 10px 10px 0 0;
    font-size: 11px;
  }
  /* 開いているタブを、下の画面とつなげて見せる */
  .tabs a[aria-current='page'] {
    background: var(--surface);
  }
  .content {
    padding: 12px;
  }
}
@media (max-width: 379px) {
  .brand h1 {
    position: absolute;
    clip-path: inset(50%);
  }
}
</style>
