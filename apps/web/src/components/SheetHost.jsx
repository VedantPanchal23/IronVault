import { useUI } from '../store/useUI.js'
import DialogSheet from './DialogSheet.jsx'
import ExercisePickerSheet from '../sheets/ExercisePickerSheet.jsx'
import ExerciseInfoSheet from '../sheets/ExerciseInfoSheet.jsx'
import RoutineEditSheet from '../sheets/RoutineEditSheet.jsx'
import WorkoutFinishSheet from '../sheets/WorkoutFinishSheet.jsx'
import BodyweightSheet from '../sheets/BodyweightSheet.jsx'
import PairDeviceSheet from '../sheets/PairDeviceSheet.jsx'
import { t } from '../lib/i18n.js'

const REGISTRY = {
  'ex-picker': { Comp: ExercisePickerSheet, title: 'Choose exercise', wide: true },
  'ex-info': { Comp: ExerciseInfoSheet, title: 'Exercise details', wide: true },
  'routine-edit': { Comp: RoutineEditSheet, title: 'Edit routine', wide: true },
  'workout-finish': { Comp: WorkoutFinishSheet, title: 'Workout summary', wide: false },
  'bw-log': { Comp: BodyweightSheet, title: 'Log body weight', wide: false },
  'meas-log': { Comp: props => <BodyweightSheet {...props} mode="meas" />, title: 'Body measurements', wide: false },
  'pair-device': { Comp: PairDeviceSheet, title: 'Pair mobile device', wide: false },
}

export default function SheetHost() {
  const sheets = useUI(s => s.sheets)
  const closeSheet = useUI(s => s.closeSheet)

  return (
    <>
      {sheets.map(sh => {
        const meta = REGISTRY[sh.id]
        if (!meta) return null
        const Comp = meta.Comp
        const close = () => closeSheet(sh.key)
        return (
          <DialogSheet
            key={sh.key}
            open
            wide={meta.wide}
            title={sh.props?.title || t(meta.title)}
            onClose={close}
          >
            <Comp {...sh.props} close={close} />
          </DialogSheet>
        )
      })}
    </>
  )
}
