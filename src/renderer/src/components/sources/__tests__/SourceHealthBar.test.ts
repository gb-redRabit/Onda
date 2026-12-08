import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import SourceHealthBar from '../SourceHealthBar.vue';

type BarProps = {
  state: 'checking' | 'ok' | 'fail' | 'unknown';
  error?: string;
  at?: number;
  ms?: number;
};

function mountBar(props: BarProps) {
  return mount(SourceHealthBar, {
    props: { itemCount: 2, downloadedCount: 1, ...props },
    global: { mocks: { $t: (key: string) => key } }
  });
}

describe('SourceHealthBar', () => {
  it.each(['checking', 'ok', 'fail'] as const)('renders the %s state', (state) => {
    const wrapper = mountBar({ state, error: 'boom' });

    expect(wrapper.get('[data-testid="source-health"]').attributes('role')).toBe('status');
    expect(wrapper.text()).toContain(`sources.health.${state}`);
  });

  it('renders the unknown state without a timestamp', () => {
    const wrapper = mountBar({ state: 'unknown' });

    expect(wrapper.text()).toContain('sources.health.unknown');
    expect(wrapper.text()).not.toContain('sources.health.checkedAt');
  });

  it('shows the timestamp, response time and counts', () => {
    const wrapper = mountBar({ state: 'ok', at: Date.now(), ms: 12 });

    expect(wrapper.text()).toContain('sources.health.items');
    expect(wrapper.text()).toContain('sources.health.downloaded');
    expect(wrapper.text()).toContain('12 ms');
    expect(wrapper.find('[title="sources.health.checkedAt"]').exists()).toBe(true);
  });
});
