import {
  env,
  AutoTokenizer,
  AutoModelForSequenceClassification,
} from "@huggingface/transformers";

env.allowRemoteModels = false;
env.localModelPath = "E:\\Software\\Models";

let tokenizer, model;

export async function getReranker() {
  if (!tokenizer || !model) {
    tokenizer = await AutoTokenizer.from_pretrained("bge-reranker-v2-m3", {
      local_files_only: true,
    });
    model = await AutoModelForSequenceClassification.from_pretrained(
      "bge-reranker-v2-m3",
      {
        local_files_only: true,
        dtype: "q8",
      },
    );
  }
  return { tokenizer, model };
}
