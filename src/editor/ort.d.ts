declare module "onnxruntime-web/webgpu" {
  export const env: typeof import("onnxruntime-web").env;
  export const InferenceSession: typeof import("onnxruntime-web").InferenceSession;
  export const Tensor: typeof import("onnxruntime-web").Tensor;
}
