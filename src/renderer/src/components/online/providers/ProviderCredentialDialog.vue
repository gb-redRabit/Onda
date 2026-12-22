<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { KeyRound, LogIn, X } from '@lucide/vue';
import { useProvidersStore } from '@renderer/stores/providers';
import ModalShell from '@renderer/components/ui/ModalShell.vue';
import OnlineButton from '../OnlineButton.vue';

const props = defineProps<{
  providerId: string;
  label: string;
}>();

const emit = defineEmits<{
  close: [];
  saved: [];
}>();

const { t } = useI18n();
const store = useProvidersStore();
const credValue = ref('');
const credError = ref('');

async function saveCred(): Promise<void> {
  if (!props.providerId) return;
  credError.value = '';
  const ok = (await window.api.invoke('providers:cred:set', {
    providerId: props.providerId,
    cookie: credValue.value.trim()
  })) as boolean;
  if (ok) {
    credValue.value = '';
    emit('saved');
    emit('close');
    await store.loadFolder(store.crumbs.length ? store.crumbs[store.crumbs.length - 1].id : null);
  } else {
    credError.value = t('providers.cookieSaveFailed');
  }
}

async function loginCred(): Promise<void> {
  if (!props.providerId) return;
  credError.value = '';
  const res = (await window.api.invoke('providers:cred:login', props.providerId)) as {
    success: boolean;
    canceled?: boolean;
    error?: string;
  };
  if (res?.success) {
    credValue.value = '';
    emit('saved');
    emit('close');
    await store.loadFolder(store.crumbs.length ? store.crumbs[store.crumbs.length - 1].id : null);
  } else if (res?.error) {
    credError.value = res.error;
  }
}
</script>

<template>
  <ModalShell
    labelled-by="provider-cookie-dialog-title"
    backdrop="dim-blur"
    panel-class="w-full max-w-md overflow-hidden"
    @close="emit('close')"
    @escape="emit('close')"
  >
    <div class="flex items-start gap-3 p-5">
      <div
        class="shrink-0 w-10 h-10 rounded-full flex items-center justify-center bg-primary/10 text-primary-text"
      >
        <KeyRound :size="18" />
      </div>
      <div class="min-w-0 flex-1">
        <h3 id="provider-cookie-dialog-title" class="text-sm font-semibold text-base-content">
          {{ t('providers.cookie') }} ? {{ label }}
        </h3>
        <p class="text-xs text-base-content/70 mt-1">{{ t('providers.cookieHelp') }}</p>
      </div>
      <button
        type="button"
        class="fx-noise p-1 fx-depth rounded-field text-base-content/50 hover:text-base-content hover:bg-base-content/10 transition-colors"
        :aria-label="t('common.close')"
        @click="emit('close')"
      >
        <X :size="16" />
      </button>
    </div>

    <div class="px-5 pb-4 space-y-2">
      <textarea
        v-model="credValue"
        rows="3"
        class="w-full rounded-field border border-hairline bg-base-200/(--glass-alpha) px-3 py-2 text-xs text-base-content fx-depth outline-hidden transition focus:border-primary focus:ring-2 focus:ring-primary/15"
        :aria-label="t('providers.cookiePlaceholder')"
        :placeholder="t('providers.cookiePlaceholder')"
        data-testid="providers-cookie-input"
      />
      <p v-if="credError" class="text-xs text-error">{{ credError }}</p>
    </div>

    <div class="flex items-center justify-end gap-2 px-5 py-4 border-t border-hairline">
      <OnlineButton
        variant="secondary"
        size="sm"
        class="mr-auto"
        data-testid="providers-cookie-login"
        @click="loginCred"
      >
        <LogIn :size="13" />
        {{ t('providers.login') }}
      </OnlineButton>
      <OnlineButton variant="secondary" size="sm" @click="emit('close')">
        {{ t('common.cancel') }}
      </OnlineButton>
      <OnlineButton variant="primary" size="sm" @click="saveCred">
        {{ t('providers.save') }}
      </OnlineButton>
    </div>
  </ModalShell>
</template>
