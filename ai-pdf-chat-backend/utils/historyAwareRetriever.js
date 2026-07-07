import {
  ChatPromptTemplate,
  MessagesPlaceholder,
} from "@langchain/core/prompts";
import { getEmbeddings, llm } from "./embeddings.js";
import { buildDocumentFilter, GLOBAL_COLLECTION_NAME } from "./helpers.js";
import { AIMessage, HumanMessage } from "@langchain/core/messages";
import { QdrantVectorStore } from "@langchain/qdrant";
import { RunnableSequence } from "@langchain/core/runnables";
import { StringOutputParser } from "@langchain/core/output_parsers";
import { BgeRerankerCompressor } from "./bgeRerankerCompressor.js";
import { CohereRerankerCompressor } from "./cohereRerankerCompressor.js";
import { generateQueries, dedupeDocuments } from "./multiQueryRetriever.js";

//createHistoryAwareRetriever 

const condensePrompt = ChatPromptTemplate.fromMessages([
  [
    "system",
    `Given a chat history and the latest user question, reformulate the question
     into a standalone question that can be understood without the chat history.
     Do NOT answer the question — only reformulate it if needed, otherwise return it as-is.`,
  ],
  new MessagesPlaceholder("chat_history"),
  ["human", "{input}"],
]);


export async function buildHistoryAwareRetriever(userId, chatId, topK = 4,  rerankTopN = 4) {
    const embeddings = getEmbeddings();

    const vectorStore = await QdrantVectorStore.fromExistingCollection(embeddings, {
        url : process.env.VECTOR_URL,
        collectionName: GLOBAL_COLLECTION_NAME
    });

    const baseRetriever = vectorStore.asRetriever({
        k: topK,
        filter: buildDocumentFilter({ userId, chatId })
    });

    // const rerankingRetriever = new ContextualCompressionRetriever({
    //     baseCompressor: new BgeRerankerCompressor({ topN: rerankTopN }),
    //     baseRetriever,
    // });

    const compressor =
      process.env.LOCAL_RERANK === "true"
        ? new BgeRerankerCompressor({ topN: rerankTopN })
        : new CohereRerankerCompressor({ topN: rerankTopN, minScore: 0.3 });

    const transformInputChain = async (input) => {
        if (!input.chat_history || input.chat_history.length === 0) {
            return input.input;
        }
        const chain = condensePrompt.pipe(llm).pipe(new StringOutputParser());
        return chain.invoke({ input: input.input, chat_history: input.chat_history });
    };


    const retrievalChain = async (standaloneQuery) => {
        const queries = await generateQueries(standaloneQuery, llm);
        const docLists = await Promise.all(queries.map(q => baseRetriever.invoke(q)));
        const mergedDocs = dedupeDocuments(docLists);
        try{
            return compressor.compressDocuments(mergedDocs, standaloneQuery);
        }catch(err){
            console.error("Error during document compression:", err);
            console.error("Reranking failed, falling back to base retrieval:", err);
            return mergedDocs.slice(0, rerankTopN); 
        }
    };


    return RunnableSequence.from([
        transformInputChain,
        retrievalChain
    ]);
};

export function toMessageObjects(history){
    return history.map((m) =>
       m.role === "user" ? new HumanMessage(m.content) : new AIMessage(m.content)
    )
}