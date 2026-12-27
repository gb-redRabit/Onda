<script setup lang="ts">
import { formatBytes } from '@shared/formatBytes';
import { Download, RefreshCw, RotateCcw, Trash2 } from '@lucide/vue';
import ExplorerPromptDialog from '@renderer/components/explorer/ExplorerPromptDialog.vue';
import SettingsGroup from '@renderer/components/settings/SettingsGroup.vue';
import { useSettingsDiagnostics } from '@renderer/composables/useSettingsDiagnostics';

const {
  promptVisible,
  promptIsConfirm,
  promptMessage,
  promptValue,
  promptConfirm,
  promptCancel,
  info,
  logs,
  resolver,
  warnings,
  busy,
  cacheBusy,
  lastClear,
  resetBusy,
  resetting,
  perf,
  rendererBoot,
  bootBarWidth,
  rendererBarWidth,
  formatTime,
  sourceLabel,
  refresh,
  onDownload,
  onClear,
  cacheDetail,
  onClearCache,
  onFactoryReset
} = useSettingsDiagnostics();
</script>

<template>
  <SettingsGroup>
    <div class="mb-3 text-sm font-medium">{{ $t('settings.runtimeDetails') }}</div>
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <template v-if="info">
        <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
          <div class="text-2xs text-base-content/50 mb-0.5">Electron</div>
          <div class="text-sm font-mono">{{ info.electron }}</div>
        </div>
        <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
          <div class="text-2xs text-base-content/50 mb-0.5">Chrome</div>
          <div class="text-sm font-mono">{{ info.chrome }}</div>
        </div>
        <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
          <div class="text-2xs text-base-content/50 mb-0.5">Node.js</div>
          <div class="text-sm font-mono">{{ info.node }}</div>
        </div>
        <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
          <div class="text-2xs text-base-content/50 mb-0.5">V8</div>
          <div class="text-sm font-mono">{{ info.v8 }}</div>
        </div>
        <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
          <div class="text-2xs text-base-content/50 mb-0.5">{{ $t('settings.os') }}</div>
          <div class="text-sm font-mono truncate" :title="info.os">{{ info.os }}</div>
        </div>
        <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
          <div class="text-2xs text-base-content/50 mb-0.5">{{ $t('settings.platform') }}</div>
          <div class="text-sm font-mono">{{ info.platform }} / {{ info.arch }}</div>
        </div>
        <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
          <div class="text-2xs text-base-content/50 mb-0.5">{{ $t('settings.uptime') }}</div>
          <div class="text-sm font-mono">{{ info.uptime }}s</div>
        </div>
      </template>
      <div class="col-span-2 p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
        <div class="text-2xs text-base-content/50 mb-0.5">
          {{ $t('settings.userDataPath') }}
        </div>
        <div class="text-xs font-mono break-all">{{ info?.userDataPath }}</div>
      </div>
      <div class="col-span-2 p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
        <div class="text-2xs text-base-content/50 mb-0.5">{{ $t('settings.logPath') }}</div>
        <div class="text-xs font-mono break-all">{{ info?.logPath }}</div>
      </div>
    </div>
  </SettingsGroup>

  <SettingsGroup>
    <div class="flex items-baseline justify-between gap-3 mb-3">
      <div class="text-sm font-medium">{{ $t('settings.perfTitle') }}</div>
      <div class="text-2xs text-base-content/50">{{ $t('settings.perfDesc') }}</div>
    </div>
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
        <div class="text-2xs text-base-content/50 mb-0.5">
          {{ $t('settings.perfRendererDom') }}
        </div>
        <div class="text-sm font-mono">
          {{
            rendererBoot.domContentLoadedMs !== null ? `${rendererBoot.domContentLoadedMs} ms` : '—'
          }}
        </div>
      </div>
      <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
        <div class="text-2xs text-base-content/50 mb-0.5">
          {{ $t('settings.perfRendererReady') }}
        </div>
        <div class="text-sm font-mono">
          {{ rendererBoot.rendererReadyMs !== null ? `${rendererBoot.rendererReadyMs} ms` : '—' }}
        </div>
      </div>
      <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
        <div class="text-2xs text-base-content/50 mb-0.5">
          {{ $t('settings.perfMainRss') }}
        </div>
        <div class="text-sm font-mono">{{ perf ? `${perf.mainRssMb} MB` : '—' }}</div>
      </div>
      <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
        <div class="text-2xs text-base-content/50 mb-0.5">
          {{ $t('settings.perfProcesses') }}
        </div>
        <div class="text-sm font-mono">{{ perf?.processes.length ?? 0 }}</div>
      </div>
      <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
        <div class="text-2xs text-base-content/50 mb-0.5">
          {{ $t('settings.perfLastScan') }}
        </div>
        <div class="text-sm font-mono">
          {{
            perf?.metrics
              ? `${perf.metrics.library.lastScanMs} ms / ${perf.metrics.library.lastScanFiles}`
              : '-'
          }}
        </div>
      </div>
      <div class="p-3 rounded-box bg-base-200/(--glass-alpha) border border-hairline">
        <div class="text-2xs text-base-content/50 mb-0.5">
          {{ $t('settings.perfCoverCache') }}
        </div>
        <div class="text-sm font-mono">
          {{
            perf?.metrics
              ? `${formatBytes(perf.metrics.cache.bytes)} (${perf.metrics.cache.entries})`
              : '-'
          }}
        </div>
      </div>
    </div>
    <div
      v-if="perf?.metrics"
      class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-2xs text-base-content/50"
    >
      <span>
        {{
          $t('settings.perfPatchStats', {
            patches: perf.metrics.library.patches,
            ms: perf.metrics.library.lastPatchMs,
            files: perf.metrics.library.lastPatchFiles
          })
        }}
      </span>
      <span>
        {{
          $t('settings.perfVariantCache', {
            size: formatBytes(perf.metrics.cache.variantBytes),
            entries: perf.metrics.cache.variantEntries
          })
        }}
      </span>
    </div>
    <div v-if="perf && perf.phases.length" class="mt-3 space-y-1">
      <div class="text-2xs text-base-content/50 mb-1.5">
        {{ $t('settings.perfBootTimeline') }}
      </div>
      <div v-for="phase in perf.phases" :key="phase.label" class="flex items-center gap-2 text-xs">
        <span class="font-mono text-base-content/60 w-16 text-right shrink-0 tabular-nums">
          {{ phase.ms }} ms
        </span>
        <span class="flex-1 h-1.5 rounded-full bg-base-content/10 overflow-hidden">
          <span class="block h-full bg-primary" :style="{ width: bootBarWidth(phase.ms) }" />
        </span>
        <span class="text-base-content/70 w-40 truncate shrink-0" :title="phase.label">
          {{ phase.label }}
        </span>
      </div>
    </div>
    <div v-else class="text-xs text-base-content/50">{{ $t('settings.perfEmpty') }}</div>
    <div v-if="rendererBoot.phases.length" class="mt-3 space-y-1">
      <div class="text-2xs text-base-content/50 mb-1.5">
        {{ $t('settings.perfRendererTimeline') }}
      </div>
      <div
        v-for="phase in rendererBoot.phases"
        :key="phase.label"
        class="flex items-center gap-2 text-xs"
      >
        <span class="font-mono text-base-content/60 w-16 text-right shrink-0 tabular-nums">
          {{ phase.ms }} ms
        </span>
        <span class="flex-1 h-1.5 rounded-full bg-base-content/10 overflow-hidden">
          <span class="block h-full bg-primary" :style="{ width: rendererBarWidth(phase.ms) }" />
        </span>
        <span class="text-base-content/70 w-40 truncate shrink-0" :title="phase.label">
          {{ phase.label }}
        </span>
      </div>
    </div>
  </SettingsGroup>

  <SettingsGroup>
    <div class="flex items-baseline justify-between gap-3 mb-3">
      <div class="text-sm font-medium">{{ $t('settings.resolverTitle') }}</div>
      <div class="text-2xs text-base-content/50">{{ $t('settings.resolverDesc') }}</div>
    </div>
    <div v-if="resolver.length" class="space-y-2">
      <div
        v-for="row in resolver"
        :key="row.tool"
        class="flex items-start justify-between gap-3 text-xs"
      >
        <div class="flex items-center gap-2 min-w-0 pt-0.5">
          <span
            class="w-1.5 h-1.5 rounded-full shrink-0"
            :class="row.broken ? 'bg-warning' : row.path ? 'bg-success' : 'bg-error'"
          />
          <span class="font-medium">{{ row.tool }}</span>
          <span
            class="text-2xs px-1.5 py-0.5 rounded-field bg-base-content/10 text-base-content/50 font-medium"
          >
            {{ sourceLabel(row.source) }}
          </span>
        </div>
        <div class="text-right min-w-0">
          <div v-if="row.broken" class="text-warning font-medium truncate" :title="row.error ?? ''">
            {{ $t('settings.depBroken')
            }}<span v-if="row.error" class="text-base-content/50 font-normal">
              — {{ row.error }}</span
            >
          </div>
          <div v-else-if="row.version" class="font-mono text-base-content/50">
            v{{ row.version }}
          </div>
          <div v-else class="text-base-content/60">{{ $t('settings.depMissing') }}</div>
          <div
            v-if="row.path"
            class="text-2xs font-mono text-base-content/60 truncate max-w-[320px]"
            :title="row.path"
          >
            {{ row.path }}
          </div>
        </div>
      </div>
    </div>
    <div v-else class="text-xs text-base-content/50">{{ $t('settings.resolverEmpty') }}</div>
  </SettingsGroup>

  <SettingsGroup>
    <div class="flex items-baseline justify-between gap-3 mb-3">
      <div class="text-sm font-medium">{{ $t('settings.warningsTitle') }}</div>
      <div class="text-2xs text-base-content/50">{{ $t('settings.warningsDesc') }}</div>
    </div>
    <div v-if="warnings.length" class="space-y-1">
      <div v-for="(w, i) in warnings" :key="i" class="flex items-start gap-2 text-xs">
        <span class="font-mono text-2xs text-base-content/60 shrink-0 pt-0.5">
          {{ formatTime(w.at) }}
        </span>
        <span class="text-base-content/70 wrap-break-word min-w-0">{{ w.text }}</span>
        <span
          v-if="w.count > 1"
          class="text-2xs px-1.5 py-0.5 rounded-field bg-warning/15 text-warning font-medium shrink-0"
        >
          ×{{ w.count }}
        </span>
      </div>
    </div>
    <div v-else class="text-xs text-base-content/50">{{ $t('settings.warningsEmpty') }}</div>
  </SettingsGroup>

  <SettingsGroup>
    <div class="flex items-baseline justify-between gap-3 mb-3">
      <div class="text-sm font-medium">{{ $t('settings.cacheTitle') }}</div>
      <div class="text-2xs text-base-content/50 text-right">
        {{ $t('settings.cacheDesc') }}
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-3">
      <button
        type="button"
        class="fx-noise flex items-center gap-1.5 px-3 py-1.5 fx-depth rounded-field border border-error/40 text-error text-xs font-medium hover:bg-error/10 transition-colors disabled:opacity-50"
        :disabled="cacheBusy"
        @click="onClearCache"
      >
        <Trash2 :size="14" />{{ $t('settings.cacheClear') }}
      </button>
      <span v-if="lastClear" class="text-2xs text-base-content/50">
        {{ cacheDetail(lastClear) }}
      </span>
    </div>
  </SettingsGroup>

  <SettingsGroup>
    <div class="flex items-baseline justify-between gap-3 mb-3">
      <div class="text-sm font-medium text-error">{{ $t('settings.resetFactoryTitle') }}</div>
      <div class="text-2xs text-base-content/50 text-right">
        {{ $t('settings.resetFactoryDesc') }}
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-3">
      <button
        type="button"
        class="fx-noise flex items-center gap-1.5 px-3 py-1.5 fx-depth rounded-field bg-error text-error-content text-xs font-medium hover:bg-error/90 transition-colors disabled:opacity-50"
        :disabled="resetBusy || resetting"
        @click="onFactoryReset"
      >
        <RotateCcw :size="14" />{{ $t('settings.resetFactoryButton') }}
      </button>
      <span v-if="resetting" class="text-2xs text-error font-medium">
        {{ $t('settings.resetFactoryRestarting') }}
      </span>
    </div>
  </SettingsGroup>

  <div class="flex items-center gap-2">
    <button
      type="button"
      class="fx-noise flex items-center gap-1.5 px-3 py-1.5 fx-depth rounded-field bg-base-100 border border-hairline text-xs font-medium hover:bg-base-content/10 transition-colors"
      :disabled="busy"
      @click="refresh"
    >
      <RefreshCw :size="14" />{{ $t('settings.depRefresh') }}
    </button>
    <button
      type="button"
      class="fx-noise flex items-center gap-1.5 px-3 py-1.5 fx-depth rounded-field bg-base-100 border border-hairline text-xs font-medium hover:bg-base-content/10 transition-colors"
      @click="onDownload"
    >
      <Download :size="14" />{{ $t('settings.downloadLog') }}
    </button>
    <button
      type="button"
      class="fx-noise flex items-center gap-1.5 px-3 py-1.5 fx-depth rounded-field border border-error/40 text-error text-xs font-medium hover:bg-error/10 transition-colors"
      @click="onClear"
    >
      <Trash2 :size="14" />{{ $t('settings.clearLog') }}
    </button>
  </div>

  <SettingsGroup :padded="false">
    <pre
      class="h-64 overflow-auto p-4 text-2xs leading-relaxed font-mono text-base-content/70 whitespace-pre-wrap wrap-break-word"
      >{{ logs || $t('settings.logEmpty') }}</pre>
  </SettingsGroup>

  <ExplorerPromptDialog
    :visible="promptVisible"
    :is-confirm="promptIsConfirm"
    :message="promptMessage"
    :value="promptValue"
    @update:value="promptValue = $event"
    @confirm="promptConfirm"
    @cancel="promptCancel"
  />
</template>
