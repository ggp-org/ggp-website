import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MetricCard } from '../src/index.js';

describe('InfoTooltip via MetricCard', () => {
  it('renders an accessible toggletip trigger and adjacent hint tooltip', () => {
    render(
      <MetricCard
        label="Skill Signal"
        value="+0.20"
        detail="Mean correlation (r)"
        infoLabel="About Skill Signal"
        info={
          <>
            <p>Measures how strongly higher-rated players outscore weaker players.</p>
            <p>Calculated as the mean per-role Pearson correlation (r).</p>
          </>
        }
      />
    );

    const trigger = screen.getByRole('button', { name: 'About Skill Signal' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('popovertargetaction', 'show');
    const targetId = trigger.getAttribute('popovertarget');
    expect(targetId).toBeTruthy();
    expect(trigger).toHaveAttribute('interestfor', targetId);

    const tooltip = trigger.nextElementSibling;
    expect(tooltip).not.toBeNull();
    expect(tooltip).toHaveAttribute('id', targetId);
    expect(tooltip).toHaveAttribute('role', 'tooltip');
    expect(tooltip).toHaveAttribute('popover', 'hint');
    expect(tooltip?.textContent).toContain('Pearson correlation (r)');
  });
});
