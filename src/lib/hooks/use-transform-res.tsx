export type TransformRes = (dimensions: { h?: number; w?: number }) => number

const resolveDimension: TransformRes = ({ h = 0, w = 0 }) => h || w

export const useTransformRes = ({
  returnInput: _returnInput = true,
}: {
  returnInput?: boolean
} = {}): TransformRes => resolveDimension
