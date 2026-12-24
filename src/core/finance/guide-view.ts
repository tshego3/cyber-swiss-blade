import { el } from '../dom';
import { icon } from '../icons';
import type { Guide, GuideStep } from './guide';

function stepItem(step: GuideStep, index: number): HTMLElement {
  return el('li', { class: 'prop-step', attrs: { 'data-done': step.done } }, [
    el('span', { class: 'prop-step-mark', attrs: { 'aria-hidden': 'true' } }, [step.done ? icon('check', 14) : String(index + 1)]),
    el('div', { class: 'prop-step-body' }, [
      el('p', { class: 'prop-step-title' }, [
        el('strong', { text: step.title }),
        el('span', { class: 'muted small', text: step.done ? ' Done' : step.optional ? ' Optional' : ' To do' }),
      ]),
      el('p', { class: 'muted small', text: step.text }),
    ]),
    el('a', { class: `button ${step.done ? 'button-ghost' : 'button-secondary'}`, text: step.done ? 'Change' : step.action, attrs: { href: step.href } }),
  ]);
}

// The getting-started checklist: what the app still needs from you, and a link to each place.
export function guideCard(guide: Guide): HTMLElement {
  const title = guide.ready ? 'Your setup is ready' : `Getting started: ${guide.requiredDone} of ${guide.required} steps done`;
  const intro = guide.ready
    ? 'Every tab uses your own figures now. The optional steps make the tax more exact.'
    : 'The app shows example figures until you finish these steps. Each one takes a minute or two.';
  return el('details', { class: 'card prop-section prop-collapsible prop-guide', attrs: { open: !guide.ready } }, [
    el('summary', { class: 'prop-summary' }, [el('h2', { class: 'section-title', text: title }), el('span', { class: 'muted small', text: intro })]),
    el('ol', { class: 'prop-steps' }, guide.steps.map(stepItem)),
  ]);
}
