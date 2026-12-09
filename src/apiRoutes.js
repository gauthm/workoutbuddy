import { createBodyweightRouter } from './routes/bodyweight.js'
import { createEquipmentRouter } from './routes/equipment.js'
import { createExercisesRouter } from './routes/exercises.js'
import { createDataRouter } from './routes/exportImport.js'
import { createProgramsRouter } from './routes/programs.js'
import { createSessionsRouter } from './routes/sessions.js'
import { createSetsRouter } from './routes/sets.js'
import { createSettingsRouter } from './routes/settings.js'
import { createStatsRouter } from './routes/stats.js'
import { createTemplatesRouter, createTemplateExercisesRouter } from './routes/templates.js'
import { createUserProfileRouter } from './routes/userProfile.js'

export function createApiRoutes(db, dataOperations) {
  return [
    ['/api/v1/settings', createSettingsRouter(db)],
    ['/api/v1/exercises', createExercisesRouter(db)],
    ['/api/v1/equipment', createEquipmentRouter(db)],
    ['/api/v1/programs', createProgramsRouter(db)],
    ['/api/v1/templates', createTemplatesRouter(db)],
    ['/api/v1/template-exercises', createTemplateExercisesRouter(db)],
    ['/api/v1/sessions', createSessionsRouter(db, dataOperations.backup)],
    ['/api/v1', createSetsRouter(db)],
    ['/api/v1/stats', createStatsRouter(db)],
    ['/api/v1/bodyweight', createBodyweightRouter(db)],
    ['/api/v1/user-profile', createUserProfileRouter(db)],
    ['/api/v1', createDataRouter(db, dataOperations)],
  ]
}
