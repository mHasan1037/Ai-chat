import { BaseDocumentCompressor } from "@langchain/core/retrievers/document_compressors";
import { getReranker } from "./rerankerModel.js";

export class BgeRerankerCompressor extends BaseDocumentCompressor {
  constructor({ topN = 4, minScore = -Infinity } = {}) {
    super();
    this.topN = topN;
    this.minScore = minScore;
  }

  async compressDocuments(documents, query) {
    if (!documents.length) return documents;

    const { tokenizer, model } = await getReranker();

    const queries = new Array(documents.length).fill(query);
    const passages = documents.map((d) => d.pageContent);

    const inputs = await tokenizer(queries, passages, {
      padding: true,
      truncation: true,
    });

    const { logits } = await model(inputs);
    const scores = Array.from(logits.data); 

    console.log(`\n[Reranker] Query: "${query}"`);
    documents.forEach((doc, i) => {
      console.log(
        `  score=${scores[i].toFixed(3)} | ${doc.pageContent.slice(0, 80).replace(/\n/g, " ")}...`
      );
    });

    return documents
      .map((doc, i) => ({ doc, score: scores[i] }))
      .filter((s) => s.score >= this.minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, this.topN)
      .map(({ doc, score }) => {
        doc.metadata = { ...doc.metadata, rerankScore: score };
        return doc;
      });
  }
}