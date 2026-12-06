import type { RobotModelType } from '../api/types'
import { RobotModelA } from './RobotModelA'
import { RobotModelB } from './RobotModelB'
import { RobotModelC } from './RobotModelC'

interface Props {
  modelType: RobotModelType
  online: boolean
  size?: number
}

export function RobotVisual({ modelType, online, size }: Props) {
  switch (modelType) {
    case 'B':
      return <RobotModelB online={online} size={size} />
    case 'C':
      return <RobotModelC online={online} size={size} />
    case 'A':
    default:
      // Unknown values fall back to the rover rather than rendering nothing.
      return <RobotModelA online={online} size={size} />
  }
}
