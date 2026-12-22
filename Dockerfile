FROM node:24-alpine
WORKDIR /sample
COPY stock.ts stock.test.ts ./
USER node
CMD ["node","--test","stock.test.ts"]
