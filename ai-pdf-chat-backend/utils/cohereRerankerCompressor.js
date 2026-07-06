import { BaseDocumentCompressor } from "@langchain/core/retrievers/document_compressors";
import { CohereClient } from "cohere-ai";

const cohere = new CohereClient({ token: process.env.COHERE_API_KEY });

export class CohereRerankerCompressor extends BaseDocumentCompressor {
  constructor({ topN = 4, minScore = 0 } = {}) {
    super();
    this.topN = topN;
    this.minScore = minScore; // Cohere scores are 0–1, so 0 is a sane default (not -Infinity)
  }

  async compressDocuments(documents, query) {
    if (!documents.length) return documents;

    const response = await cohere.rerank({
      model: "rerank-v3.5",
      query,
      documents: documents.map((d) => d.pageContent),
      topN: this.topN, // Cohere can do the top-N cut for you server-side
    });

    console.log(`\n[CohereReranker] Query: "${query}"`);
    response.results.forEach((r) => {
      console.log(
        `  score=${r.relevanceScore.toFixed(3)} | ${documents[r.index].pageContent
          .slice(0, 80)
          .replace(/\n/g, " ")}...`
      );
    });

    return response.results
      .filter((r) => r.relevanceScore >= this.minScore)
      .map((r) => {
        const doc = documents[r.index];
        doc.metadata = { ...doc.metadata, rerankScore: r.relevanceScore };
        return doc;
      });
  }
}