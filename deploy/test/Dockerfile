FROM node:24-bookworm-slim
ARG ROLE
ARG BEHAVIOUR
# VERSION only makes otherwise equal images get different digests.
ARG VERSION
ENV ROLE=$ROLE BEHAVIOUR=$BEHAVIOUR VERSION=$VERSION
COPY server.js /server.js
CMD ["node", "/server.js"]
