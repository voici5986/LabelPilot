/** 生成按钮的状态机：可用 / 禁用 / 生成中 / 成功 / 失败 */
export type GenerationStatus = "idle" | "generating" | "success" | "error";
