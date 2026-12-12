(function () {
    'use strict';

    const witnesses = {
        einsiedeln: { siglum: 'E', name: 'Einsiedeln' },
        vaticanus: { siglum: 'V', name: 'Vaticanus' }
    };

    angular.module('evtviewer').directive('galenusWitnessApparatus', function () {
        return {
            restrict: 'E',
            scope: {},
            controllerAs: '$ctrl',
            template: `
                <section class="galenus-witness-pane" aria-label="Base manuscript">
                    <header><galenus-page-navigation panel="reading"></galenus-page-navigation></header>
                    <div class="galenus-witness-scroll">
                        <p ng-repeat="paragraph in $ctrl.paragraphs track by $index"><span ng-repeat="part in paragraph track by $index"><span ng-if="!part.variant" ng-bind="part.text"></span><button type="button" ng-if="part.variant" class="galenus-witness-locus" ng-class="{selected: $ctrl.active === part.variant.number}" id="galenus-locus-{{part.variant.number}}" ng-click="$ctrl.jump('variant', part.variant.number)"><span ng-bind="part.text"></span><sup aria-label="Variant {{part.variant.number}}" ng-bind="part.variant.number"></sup></button></span></p>
                    </div>
                </section>
                <section class="galenus-witness-pane" aria-label="Variants">
                    <header>Variants in {{$ctrl.other.name}} ({{$ctrl.other.siglum}})</header>
                    <div class="galenus-witness-scroll">
                        <ol class="galenus-variant-list">
                            <li ng-repeat="variant in $ctrl.variants track by variant.number"
                                id="galenus-variant-{{variant.number}}" tabindex="-1"
                                ng-class="{selected: $ctrl.active === variant.number}">
                                <button type="button" ng-click="$ctrl.jump('locus', variant.number)"
                                    aria-label="Show variant {{variant.number}} in the base text">{{variant.number}}</button>
                                <dl>
                                    <dt>{{$ctrl.other.name}}</dt>
                                    <dd><span ng-if="variant.other" ng-bind="variant.other"></span><i ng-if="!variant.other">om.</i></dd>
                                    <dt>{{$ctrl.base.name}}</dt>
                                    <dd><span ng-if="variant.base" ng-bind="variant.base"></span><i ng-if="!variant.base">om.</i></dd>
                                </dl>
                            </li>
                        </ol>
                    </div>
                </section>
            `,
            controller: ['$scope', '$element', 'evtInterface', 'parsedData', function ($scope, $element, viewer, data) {
                const ctrl = this;

                function reading(entry, witness) {
                    const node = Array.from(entry.children).find(child =>
                        (child.localName === 'lem' || child.localName === 'rdg') &&
                        (child.getAttribute('wit') || '').split(/\s+/).includes('#' + witness.siglum));
                    return node ? node.textContent.trim() : null;
                }

                $scope.$watchGroup([
                    () => viewer.getState('currentDoc'),
                    () => data.getDocument('doc_1')
                ], ([docId, alignment]) => {
                    if (!alignment || !witnesses[docId]) return;
                    ctrl.base = witnesses[docId];
                    ctrl.other = witnesses[docId === 'einsiedeln' ? 'vaticanus' : 'einsiedeln'];
                    ctrl.active = undefined;
                    ctrl.variants = [];
                    ctrl.paragraphs = Array.from(alignment.content.querySelectorAll('body p')).map(paragraph =>
                        Array.from(paragraph.childNodes).map(node => {
                            if (node.nodeType === 3) return { text: node.nodeValue };
                            if (node.localName !== 'app') return null;

                            const base = reading(node, ctrl.base);
                            const other = reading(node, ctrl.other);
                            if (base === other || base === null || other === null) return { text: base };

                            const variant = { base, other, number: ctrl.variants.length + 1 };
                            ctrl.variants.push(variant);
                            return { text: base, variant };
                        }).filter(Boolean));
                });

                ctrl.jump = function (target, number) {
                    ctrl.active = number;
                    const entry = $element[0].querySelector('#galenus-' + target + '-' + number);
                    entry.focus({ preventScroll: true });
                    entry.scrollIntoView({ block: 'nearest' });
                };
            }]
        };
    });
})();
