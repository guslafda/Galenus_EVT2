(function () {
    'use strict';

    const manuscripts = ['einsiedeln', 'vaticanus'];
    const app = angular.module('evtviewer');

    // Keep the release bundle intact and replace only the marked boxes' navigation.
    function decorate(name, decorator) {
        app.config(['$provide', function ($provide) {
            $provide.decorator(name, decorator);
        }]);
    }

    decorate('boxDirective', ['$delegate', function ($delegate) {
        const box = $delegate[0];
        const template = box.template;
        box.template = function (element) {
            const panel = element.attr('data-galenus-navigation');
            if (panel !== 'image' && panel !== 'text' && panel !== 'reading') return template;

            const selector = /<evt-select\s+data-id="{{::selector\.id}}"/;
            return template.replace(selector,
                '<galenus-page-navigation panel="' + panel + '"></galenus-page-navigation>\n' +
                '        <evt-select ng-if="selector.type !== \'page\' && selector.type !== \'div\' && selector.type !== \'document\'"\n' +
                '            data-id="{{::selector.id}}"');
        };
        return $delegate;
    }]);

    decorate('evtWitnessRefDirective', ['$delegate', function ($delegate) {
        const witnessRef = $delegate[0];
        witnessRef.template = witnessRef.template.replace('{{ ::witness }}', `
            <span class="galenus-witness-siglum">{{ ::witness }}</span>
            <span class="galenus-witness-name" ng-if="::witness === 'E'">Einsiedeln</span>
            <span class="galenus-witness-name" ng-if="::witness === 'V'">Vaticanus</span>
        `);
        return $delegate;
    }]);

    app.factory('galenusPages', ['parsedData', function (data) {
        function documents() {
            return manuscripts.map(id => data.getDocument(id)).filter(doc => doc && doc.pages.length);
        }

        function pages() {
            return documents().flatMap(doc => doc.pages.map(id => {
                const page = data.getPage(id);
                return { id, docId: doc.value, label: doc.label + ', page ' + (page.n || page.label) };
            }));
        }

        return { documents, pages };
    }]);

    decorate('evtInterface', ['$delegate', 'galenusPages', '$location', 'parsedData', function (viewer, navigation, $location, data) {
        function moveTo(indexForPage) {
            const pages = navigation.pages();
            const currentIndex = pages.findIndex(page => page.id === viewer.getState('currentPage'));
            const target = pages[indexForPage(currentIndex, pages.length)];
            if (target) {
                navigation.select(target);
            }
            return {
                newPageId: target && target.id,
                isFirst: !!target && target === pages[0],
                isLast: !!target && target === pages[pages.length - 1]
            };
        }

        function inImageText(action, handler) {
            const original = viewer[action];
            viewer[action] = function () {
                return viewer.getState('currentViewMode') === 'imgTxt'
                    ? handler() : original.apply(viewer, arguments);
            };
        }

        navigation.select = function (page) {
            if (viewer.getState('currentViewMode') === 'readingTxt') {
                viewer.updateState('currentEdition', page.docId === 'doc_1' ? 'critical' : 'diplomatic');
            }
            if (viewer.getState('currentDoc') !== page.docId) {
                viewer.updateState('currentDoc', page.docId);
                const document = data.getDocument(page.docId);
                if (document.divs.length) {
                    viewer.updateDiv(page.docId, document.divs[0]);
                }
            }
            viewer.updateState('currentPage', page.id);
            viewer.updateUrl();
        };

        const updateParams = viewer.updateParams;
        viewer.updateParams = function (params) {
            if ($location.path() === '/readingTxt' && viewer.isViewModeAvailable('readingTxt')) {
                const query = $location.search();
                const manuscript = navigation.documents().find(doc => doc.value === query.d);
                const document = manuscript || data.getDocument('doc_1');
                if (document) {
                    updateParams.call(viewer, angular.extend({}, params, query, {
                        viewMode: 'readingTxt', d: document.value, s: document.divs[0]
                    }));
                    viewer.updateState('currentEdition', manuscript ? 'diplomatic' : 'critical');
                    viewer.updateState('currentPage',
                        document.pages.includes(query.p) ? query.p : document.pages[0]);
                    return;
                }
            }

            if ($location.path() !== '/imgTxt' || !viewer.isViewModeAvailable('imgTxt')) {
                return updateParams.call(viewer, params);
            }

            // EVT2's startup page check looks at the comparison edition instead of the page.
            const query = $location.search();
            const pages = navigation.pages();
            if (!pages.length) return updateParams.call(viewer, params);
            const requestedPage = pages.find(page => page.id === query.p);
            const firstInDocument = pages.find(page => page.docId === query.d);
            const page = requestedPage || firstInDocument || pages[0];
            updateParams.call(viewer, angular.extend({}, params, query, {
                viewMode: 'imgTxt',
                d: page.docId,
                s: undefined
            }));
            viewer.updateState('currentEdition', 'diplomatic');
            viewer.updateState('currentPage', page.id);
        };

        inImageText('goToFirstPage', () => moveTo(() => 0));
        inImageText('goToLastPage', () => moveTo((index, count) => count - 1));
        inImageText('goToPrevPage', () => moveTo(index => index - 1));
        inImageText('goToNextPage', () => moveTo(index => index + 1));
        inImageText('isCurrentPageFirst', () => {
            const pages = navigation.pages();
            return !pages.length || viewer.getState('currentPage') === pages[0].id;
        });
        inImageText('isCurrentPageLast', () => {
            const pages = navigation.pages();
            return !pages.length || viewer.getState('currentPage') === pages[pages.length - 1].id;
        });
        return viewer;
    }]);

    app.directive('galenusPageNavigation', function () {
        return {
            restrict: 'E',
            scope: { panel: '@' },
            bindToController: true,
            controllerAs: '$ctrl',
            template: `
                <select ng-if="$ctrl.panel !== 'image'" aria-label="Manuscript"
                    ng-model="$ctrl.documentId"
                    ng-options="doc.value as doc.label for doc in $ctrl.documents"
                    ng-change="$ctrl.selectManuscript()"></select>
                <select ng-if="$ctrl.panel !== 'reading'" aria-label="{{$ctrl.panel === 'image' ? 'Facsimile page' : 'Transcription page'}}"
                    ng-model="$ctrl.pageId"
                    ng-options="page.id as page.label for page in $ctrl.pages"
                    ng-change="$ctrl.selectPage()"></select>
            `,
            controller: ['$scope', 'evtInterface', 'galenusPages', 'parsedData', function ($scope, viewer, navigation, data) {
                const ctrl = this;

                $scope.$watchGroup([
                    () => viewer.getState('currentDoc'),
                    () => viewer.getState('currentPage'),
                    () => navigation.documents().length
                ], ([docId, pageId]) => {
                    ctrl.documentId = docId;
                    ctrl.pageId = pageId;
                    ctrl.documents = navigation.documents();
                    if (ctrl.panel === 'reading' && data.getDocument('doc_1')) {
                        ctrl.documents.unshift({ value: 'doc_1', label: 'Aligned text' });
                    }
                    const pages = navigation.pages();
                    ctrl.pages = ctrl.panel === 'image' ? pages : pages.filter(page => page.docId === docId);
                });

                ctrl.selectManuscript = function () {
                    const document = data.getDocument(ctrl.documentId);
                    if (document && document.pages.length) {
                        navigation.select({ docId: document.value, id: document.pages[0] });
                    }
                };

                ctrl.selectPage = function () {
                    const page = ctrl.pages.find(page => page.id === ctrl.pageId);
                    if (page) {
                        navigation.select(page);
                    }
                };
            }]
        };
    });
})();
