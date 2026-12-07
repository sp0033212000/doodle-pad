<script setup lang="ts">
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import { useEditorStore } from '../stores/editor';
import { LOCALES, setLocale, type Locale } from '../i18n';

const { t, locale } = useI18n();
const editor = useEditorStore();
const { cursorPos, canvasSize, tool, zoom } = storeToRefs(editor);

const posText = computed(() => (cursorPos.value ? t('status.pos', cursorPos.value) : t('status.posNone')));
/** 回饋：開啟 GitHub 的新 issue 頁（可選回報 bug 或提供建議） */
const FEEDBACK_URL = 'https://github.com/sp0033212000/doodle-pad/issues/new/choose';

const zoomText = computed(() => `${Math.round(zoom.value * 100)}%`);
</script>

<template>
  <div class="statusbar">
    <span class="pos">{{ posText }}</span>
    <span>{{ t('status.canvas', canvasSize) }}</span>
    <span class="tool-name">{{ t('status.tool', { name: t(`tools.${tool}`) }) }}</span>
    <span class="zoom">
      <button data-action="zoom-out" :title="t('status.zoomOut')" @click="editor.zoomOut()">−</button>
      <button
        class="zoom-label"
        data-action="zoom-reset"
        :title="t('status.zoomReset')"
        @click="editor.zoomReset()"
      >
        {{ zoomText }}
      </button>
      <button data-action="zoom-in" :title="t('status.zoomIn')" @click="editor.zoomIn()">+</button>
    </span>
    <a
      class="feedback"
      data-action="feedback"
      :href="FEEDBACK_URL"
      target="_blank"
      rel="noopener noreferrer"
      :title="t('status.feedbackTitle')"
    >
      💬 {{ t('status.feedback') }}
    </a>
    <select
      class="locale"
      data-control="locale"
      :title="t('language.label')"
      :aria-label="t('language.label')"
      :value="locale"
      @change="setLocale(($event.target as HTMLSelectElement).value as Locale)"
    >
      <option v-for="l in LOCALES" :key="l.value" :value="l.value">{{ l.label }}</option>
    </select>
  </div>
</template>
