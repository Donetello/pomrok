// Builds, tests, publishes and releases Pomrok. Set up as one Pipeline job that reads this file from "main" only:
// not a multibranch job, because pull requests from outside must never run on this server.
// The scripts in ci/ do the work and can be run by hand.
pipeline {
  agent { label 'docker' }
  options {
    timeout(time: 30, unit: 'MINUTES')
    disableConcurrentBuilds() // waits; a running release must not be cancelled
    buildDiscarder(logRotator(numToKeepStr: '50'))
    skipStagesAfterUnstable()
  }
  triggers { pollSCM('H/5 * * * *') } // GitHub cannot reach this Jenkins
  environment {
    BUILDX_NO_DEFAULT_ATTESTATIONS = '1' // one plain image per digest
  }
  stages {
    stage('Lint and types') {
      steps {
        sh 'docker build --pull --target source --tag "pomrok-source:$BUILD_NUMBER" .'
        sh 'bash ci/check.sh lint "pomrok-source:$BUILD_NUMBER"'
      }
    }
    stage('Tests') {
      steps {
        sh 'rm -rf reports'
        sh 'bash ci/check.sh test "pomrok-source:$BUILD_NUMBER"'
      }
      post { always { junit 'reports/junit.xml' } }
    }
    stage('Build images') {
      steps {
        sh 'docker build --target api --tag "pomrok-api:$BUILD_NUMBER" .'
        sh 'docker build --target web --tag "pomrok-web:$BUILD_NUMBER" .'
      }
    }
    stage('Smoke test') {
      steps { sh 'bash ci/smoke-test.sh "pomrok-api:$BUILD_NUMBER" "pomrok-web:$BUILD_NUMBER"' }
    }
    stage('Publish to Harbor') {
      when { expression { env.GIT_BRANCH == 'origin/main' } }
      environment { REG = credentials('harbor-pomrok-ci') } // gives REG_USR and REG_PSW
      steps {
        sh 'bash ci/publish.sh "$BUILD_NUMBER"'
        archiveArtifacts 'images.digest'
      }
    }
    stage('Deploy') {
      when {
        expression { env.GIT_BRANCH == 'origin/main' && env.POMROK_DEPLOY_HOST?.trim() }
      }
      environment { DEPLOY_KEY = credentials('pomrok-deploy-ssh') } // path to the key file
      steps {
        sh 'rm -f deploy-report.txt'
        sh 'bash ci/deploy.sh'
      }
      post { always { archiveArtifacts artifacts: 'deploy-report.txt', allowEmptyArchive: true } }
    }
    stage('Check from outside') {
      when {
        expression { env.GIT_BRANCH == 'origin/main' && env.POMROK_DEPLOY_HOST?.trim() }
      }
      steps {
        // The release already proved itself on the host, so a failure here means the network, not the version.
        sh '''
          set -eu
          curl --fail --silent --show-error --max-time 10 --retry 5 --retry-delay 3 --retry-connrefused \
            "http://$POMROK_DEPLOY_HOST:3000/" | grep --quiet 'id="battleground"'
        '''
      }
    }
  }
  post {
    success {
      script {
        if (!env.POMROK_DEPLOY_HOST?.trim()) { echo 'Deployment is off: POMROK_DEPLOY_HOST is not set in Jenkins.' }
      }
    }
    always {
      // Only the names this build created. Shared layers and the build cache stay.
      sh '''
        docker image rm "pomrok-source:$BUILD_NUMBER" "pomrok-api:$BUILD_NUMBER" "pomrok-web:$BUILD_NUMBER" >/dev/null 2>&1 || true
      '''
    }
  }
}
