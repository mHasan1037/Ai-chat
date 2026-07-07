import { ChatPromptTemplate } from "@langchain/core/prompts";
import { StringOutputParser } from "@langchain/core/output_parsers";

const multiQueryPrompt = ChatPromptTemplate.fromMessages([
  [
    "system",
    `You generate alternate phrasings of a user's question to improve document retrieval.
     Given the question below, produce 3 different versions of it that capture the same
     information need from different angles (synonyms, more specific, more general).
     Return ONLY a JSON array of strings, no preamble, no markdown fences. Example:
     ["version one", "version two", "version three"]`,
  ],
  ["human", "{question}"],
]);


export async function generateQueries(question, llm, numQueries = 3) {
  const chain = multiQueryPrompt.pipe(llm).pipe(new StringOutputParser());
  
  try{
    const raw = await chain.invoke({ question });
    const cleaned = raw.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(cleaned);
    if(!Array.isArray(parsed)) throw new Error("Not an array");
    return [question, ...parsed.slice(0, numQueries)]
  }catch(err){
    console.error("Error generating queries:", err);
    console.error("Falling back to original question only.");
    return [question];
  }
}

export function dedupeDocuments(docLists){
   const seen = new Map();

   for(const docs of docLists){
      for(const doc of docs){
         const key = doc.pageContent;
         if(!seen.has(key)){
            seen.set(key, doc);
         }
      }
    }
    return Array.from(seen.values());
}