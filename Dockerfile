FROM alpine:latest

RUN apk add --no-cache nodejs npm

RUN addgroup app && adduser app -G app -D
WORKDIR /home/app
USER app

COPY --chown=app:app package*.json ./
RUN npm install --omit=dev && npm cache clean --force

COPY --chown=app:app . ./

ENV APIFY_LOG_LEVEL=INFO

CMD npm start --silent
