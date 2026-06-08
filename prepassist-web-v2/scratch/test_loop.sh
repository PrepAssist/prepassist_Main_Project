#!/bin/bash
TOTAL=0
echo "Starting full RAG Pipeline sync loop..."
while true; do
  RES=$(curl -s -X POST http://localhost:3000/api/admin/rag-sync -H "Content-Type: application/json" -d '{"sessionId": "terminal-test-loop"}')
  PROCESSED=$(echo $RES | grep -o '"processed":[0-9]*' | cut -d: -f2)
  if [ -z "$PROCESSED" ]; then
    echo "Failed to get processed count. Response: $RES"
    break
  fi
  TOTAL=$((TOTAL + PROCESSED))
  echo "Batch finished: $PROCESSED notes processed. Total: $TOTAL"
  if [ "$PROCESSED" -lt 5 ]; then
    break
  fi
done
echo "SUCCESS: Fully Automated RAG Pipeline Finished!"
echo "Total Processed: $TOTAL notes"
