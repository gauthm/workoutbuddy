import { computed, ref, watchEffect } from '/vendor/vue.esm-browser.prod.js'
import { t, tm } from '../../i18n.js'

const WIDTH = 240
const HEIGHT = 246
const SCALE = 2
const PRIMARY = '#e35d48'
const SECONDARY = '#268fbf'

const outline = new Path2D(`
  M 0 6 C 8 6 12 12 12 21 L 11 31 Q 10 36 6 39 L 7 43 Q 14 47 26 49
  C 35 50 38 57 39 68 L 39 82 Q 42 91 45 100 L 48 118 L 52 127
  Q 54 134 50 141 Q 46 145 43 139 L 41 130 L 37 124 L 31 107 Q 27 96 27 84
  L 23 78 Q 20 86 20 94 Q 19 103 23 112 C 29 128 25 143 22 157
  L 20 170 Q 24 179 22 191 L 17 219 L 17 228 L 22 234 Q 23 240 16 241
  L 6 241 Q 3 240 4 234 L 6 218 L 7 196 Q 5 182 8 169 L 5 147 Q 2 135 0 133
  Q -2 135 -5 147 L -8 169 Q -5 182 -7 196 L -6 218 L -4 234 Q -3 240 -6 241
  L -16 241 Q -23 240 -22 234 L -17 228 L -17 219 L -22 191 Q -24 179 -20 170
  L -22 157 C -25 143 -29 128 -23 112 Q -19 103 -20 94 Q -20 86 -23 78
  L -27 84 Q -27 96 -31 107 L -37 124 L -41 130 L -43 139 Q -46 145 -50 141
  Q -54 134 -52 127 L -48 118 L -45 100 Q -42 91 -39 82 L -39 68
  C -38 57 -35 50 -26 49 Q -14 47 -7 43 L -6 39 Q -10 36 -11 31 L -12 21
  C -12 12 -8 6 0 6 Z
`)

// Each path covers the right half of the sketch and is mirrored when drawn.
const front = {
  neck: 'M 1 36 Q 4 37 6 36 L 7 43 L 12 47 L 2 51 Z',
  chest: 'M 2 53 Q 13 48 24 53 Q 28 59 26 67 Q 19 76 2 72 Z',
  shoulders: 'M 26 52 C 34 52 37 58 37 69 Q 34 74 28 70 Q 30 61 26 52 Z',
  biceps: 'M 28 73 Q 34 77 37 72 L 38 85 Q 35 91 29 88 Z',
  forearms: 'M 30 91 Q 35 94 39 87 Q 44 100 46 119 L 42 125 Q 34 108 30 91 Z',
  core: 'M 2 75 Q 13 77 22 72 Q 17 87 18 98 L 20 105 L 6 115 Q 2 111 2 104 Z',
  quads: 'M 20 110 Q 27 122 24 139 Q 22 157 17 168 L 11 165 Q 12 147 6 136 Q 12 121 20 110 Z',
  inner_thigh: 'M 18 110 Q 10 119 5 132 L 2 130 Q 2 117 18 110 Z M 5 139 Q 10 151 9 162 Z',
}
const back = {
  neck: 'M 1 35 L 6 35 L 7 43 L 10 46 L 1 47 Z',
  traps: 'M 1 47 L 8 44 Q 15 49 24 50 Q 14 60 2 76 Z',
  shoulders: 'M 26 53 C 34 52 37 59 37 70 Q 32 73 27 70 Q 27 61 26 53 Z',
  triceps: 'M 27 73 Q 33 76 37 72 L 38 85 Q 35 91 29 88 Z',
  forearms: 'M 30 91 Q 35 94 39 87 Q 44 100 46 119 L 42 125 Q 34 108 30 91 Z',
  back: 'M 24 55 Q 27 65 25 73 Q 21 84 19 93 Q 11 89 3 79 Q 16 69 24 55 Z',
  lower_back: 'M 2 81 Q 10 91 17 95 L 19 104 Q 10 103 2 113 Z',
  glutes: 'M 20 107 Q 24 114 25 125 Q 22 136 9 132 Q 3 131 2 124 L 2 115 Q 10 108 20 107 Z',
  hamstrings: 'M 7 134 Q 17 140 24 132 Q 23 147 17 167 L 11 166 Q 11 150 7 134 Z',
  calves: 'M 11 171 Q 14 176 19 172 Q 24 181 20 194 L 15 216 L 9 217 L 9 195 Q 6 182 11 171 Z',
}
const views = [front, back].map(regions => Object.entries(regions)
  .map(([muscle, shape]) => [muscle, new Path2D(shape)]))

function drawDiagram(canvas, primary, secondary) {
  const context = canvas.getContext('2d')
  if (!context) return
  context.setTransform(SCALE, 0, 0, SCALE, 0, 0)
  context.clearRect(0, 0, WIDTH, HEIGHT)
  context.lineJoin = 'round'
  for (const [index, regions] of views.entries()) {
    context.save()
    context.translate((index + 0.5) * WIDTH / views.length, 0)
    context.fillStyle = '#7d8b9b'
    context.strokeStyle = '#49576a'
    context.lineWidth = 1.15
    context.fill(outline)
    context.stroke(outline)
    context.strokeStyle = '#526175'
    context.lineWidth = 0.85
    for (const side of [1, -1]) {
      context.save()
      context.scale(side, 1)
      for (const [muscle, path] of regions) {
        context.fillStyle = primary.includes(muscle) ? PRIMARY
          : secondary.includes(muscle) ? SECONDARY : '#9ba9b9'
        context.fill(path)
        context.stroke(path)
      }
      context.restore()
    }
    context.restore()
  }
}

export default {
  name: 'ExerciseMuscles',
  props: {
    primary: { type: Array, default: () => [] },
    secondary: { type: Array, default: () => [] },
  },
  setup(props) {
    const canvas = ref(null)
    const primaryMuscles = computed(() => [...new Set(props.primary)])
    const secondaryMuscles = computed(() => [...new Set(props.secondary)]
      .filter(muscle => !primaryMuscles.value.includes(muscle)))
    watchEffect(() => {
      if (canvas.value) drawDiagram(canvas.value, primaryMuscles.value, secondaryMuscles.value)
    }, { flush: 'post' })
    return {
      canvas, primaryMuscles, secondaryMuscles, t, tm,
      width: WIDTH * SCALE, height: HEIGHT * SCALE,
      colors: { '--muscle-primary': PRIMARY, '--muscle-secondary': SECONDARY },
    }
  },
  template: `
    <section v-if="primaryMuscles.length || secondaryMuscles.length" class="detail-section exercise-muscles" :style="colors">
      <h3 class="detail-section__title">{{ t('exercises.worked_muscles') }}</h3>
      <div class="exercise-muscles__content">
        <div class="exercise-muscles__legend">
          <div v-if="primaryMuscles.length" class="exercise-muscles__group exercise-muscles__group--primary">
            <h4>{{ t('exercises.primary') }}</h4>
            <ul><li v-for="muscle in primaryMuscles" :key="muscle">{{ tm(muscle) }}</li></ul>
          </div>
          <div v-if="secondaryMuscles.length" class="exercise-muscles__group exercise-muscles__group--secondary">
            <h4>{{ t('exercises.secondary') }}</h4>
            <ul><li v-for="muscle in secondaryMuscles" :key="muscle">{{ tm(muscle) }}</li></ul>
          </div>
        </div>
        <figure class="exercise-muscles__diagram">
          <canvas ref="canvas" :width="width" :height="height" role="img" :aria-label="t('exercises.muscle_diagram')"></canvas>
          <figcaption class="exercise-muscles__views">
            <span>{{ t('exercises.muscle_diagram_front') }}</span>
            <span>{{ t('exercises.muscle_diagram_back') }}</span>
          </figcaption>
        </figure>
      </div>
    </section>
  `,
}
