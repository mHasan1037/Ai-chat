import {
  env,
  AutoTokenizer,
  AutoModelForSequenceClassification,
} from "@huggingface/transformers";

env.allowRemoteModels = false;
env.localModelPath = process.env.RERANK_MODEL_PATH;

const RERANK_MODEL_NAME = process.env.RERANK_MODEL_NAME;

let tokenizer, model;

export async function getReranker() {
  if (!tokenizer || !model) {
    tokenizer = await AutoTokenizer.from_pretrained(RERANK_MODEL_NAME, {
      local_files_only: true,
    });
    model = await AutoModelForSequenceClassification.from_pretrained(
      RERANK_MODEL_NAME,
      {
        local_files_only: true,
        dtype: "q8",
      },
    );
  }
  return { tokenizer, model };
}
