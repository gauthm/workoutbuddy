import { computed, ref, watchPostEffect } from '/vendor/vue.esm-browser.prod.js'
import { t } from '../../i18n.js'
import { buildSessionWarmup, warmupFinished } from '../../utils/sessionWarmup.js'

function clock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export default {
  name: 'SessionWarmup',
  props: {
    exercises: { type: Array, required: true },
    warmup: { type: Object, required: true },
    expanded: { type: Boolean, required: true },
  },
  emits: ['toggle', 'change'],
  setup(props, { emit }) {
    const now = ref(Date.now())
    const plan = computed(() => buildSessionWarmup(props.exercises, props.warmup.extraCardio))
    const steps = computed(() => {
      let endMs = 0
      return plan.value.map(step => ({ ...step, endMs: (endMs += step.seconds * 1000) }))
    })
    const totalMs = computed(() => steps.value.at(-1).endMs)
    const elapsedMs = computed(() => {
      const { status, elapsedMs, startedAt } = props.warmup
      return elapsedMs + (status === 'running' ? Math.max(0, now.value - startedAt) : 0)
    })
    const stepIndex = computed(() => steps.value.findIndex(step => step.endMs > elapsedMs.value))
    const currentStep = computed(() => steps.value[stepIndex.value])
    const nextStep = computed(() => currentStep.value ? steps.value[stepIndex.value + 1] : null)
    const remaining = computed(() => Math.ceil(Math.max(0, (currentStep.value?.endMs ?? 0) - elapsedMs.value) / 1000))
    const finished = computed(() => warmupFinished(props.warmup.status))
    const duration = computed(() => clock(totalMs.value / 1000))

    function update(changes) {
      emit('change', { ...props.warmup, ...changes })
    }
    function start() {
      now.value = Date.now()
      update({ status: 'running', startedAt: now.value })
    }
    function finish(status) {
      update({ status, elapsedMs: Math.min(elapsedMs.value, totalMs.value), startedAt: null })
    }
    function pause() {
      now.value = Date.now()
      finish(elapsedMs.value >= totalMs.value ? 'done' : 'paused')
    }
    function tick() {
      now.value = Date.now()
      if (elapsedMs.value >= totalMs.value) finish('done')
    }
    watchPostEffect(onCleanup => {
      if (props.warmup.status !== 'running') return
      // Recompute from the wall clock after a reload or a backgrounded tab.
      const timer = setInterval(tick, 250)
      onCleanup(() => clearInterval(timer))
    })

    return { t, clock, steps, stepIndex, currentStep, nextStep, remaining, finished, duration, update, start, pause, finish }
  },
  template: `
    <section class="session-warmup" :class="{'session-warmup--expanded':expanded}">
      <div class="exercise-block__header">
        <button type="button" class="exercise-block__toggle session-warmup__toggle" :aria-expanded="expanded"
          aria-controls="session-warmup-content" @click="$emit('toggle')">
          <span class="exercise-block__heading">
            <strong class="exercise-block__name">{{ t('session.warmup') }}</strong>
            <span class="exercise-block__subtitle">{{ finished ? t('session.warmup_status_' + warmup.status)
              : t('session.warmup_session_summary', {duration}) }}</span>
          </span>
          <span class="exercise-block__chevron" aria-hidden="true">{{ expanded ? '⌃' : '⌄' }}</span>
        </button>
      </div>
      <div v-show="expanded" id="session-warmup-content" class="session-warmup__content">
        <template v-if="warmup.status === 'ready' || finished">
          <p v-if="!finished" class="session-warmup__hint">{{ t('session.warmup_session_pace') }}</p>
          <ol class="session-warmup__steps">
            <li v-for="(step,index) in steps" :key="index">
              <span>{{ t('session.warmup_move_' + step.movement) }}</span>
              <span>{{ t('session.warmup_seconds', {seconds:step.seconds}) }}</span>
            </li>
          </ol>
          <label v-if="!finished" class="session-warmup__option">
            <input type="checkbox" :checked="warmup.extraCardio" @change="update({extraCardio:$event.target.checked})" />
            {{ t('session.warmup_extra_cardio') }}
          </label>
        </template>
        <div v-else-if="currentStep" class="session-warmup__interval">
          <div class="session-warmup__current" aria-live="polite">
            <span>{{ t('session.warmup_step', {current:stepIndex + 1,total:steps.length}) }}</span>
            <strong>{{ t('session.warmup_move_' + currentStep.movement) }}</strong>
          </div>
          <span class="session-warmup__clock" role="timer">{{ clock(remaining) }}</span>
          <p v-if="nextStep">{{ t('session.warmup_next_move', {move:t('session.warmup_move_' + nextStep.movement)}) }}</p>
        </div>
        <div v-if="!finished" class="session-warmup__actions">
          <button v-if="warmup.status === 'running'" type="button" class="btn btn--primary" @click="pause()">{{ t('session.warmup_pause') }}</button>
          <button v-else type="button" class="btn btn--primary" @click="start()">{{ t(warmup.status === 'paused' ? 'session.warmup_resume' : 'session.warmup_start') }}</button>
          <button type="button" class="btn btn--secondary" @click="finish('skipped')">{{ t('session.warmup_skip') }}</button>
        </div>
      </div>
    </section>
  `,
}
